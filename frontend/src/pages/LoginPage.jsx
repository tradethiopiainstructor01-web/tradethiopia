// Sign-in page: the sign-in card beside a greeting, over the design the IT Manager chose
// (src/login/themes.js). The scenes follow the time in Addis Ababa.
import { useEffect, useRef, useState } from 'react';
import {
  Box, Button, Checkbox, Collapse, Flex, FormControl, FormLabel, HStack, Icon, IconButton, Image, Input, InputGroup,
  InputLeftElement, InputRightElement, Text, Tooltip, useMediaQuery, useToast,
} from '@chakra-ui/react';
import { motion, useAnimationControls, useReducedMotion } from 'framer-motion';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { FiAlertCircle, FiArrowRight, FiCoffee, FiEye, FiEyeOff, FiLock, FiMail, FiMap, FiMonitor, FiMoon, FiSun, FiSunrise, FiSunset } from 'react-icons/fi';
import { useUserStore, normalizeRole } from '../store/user';
import axiosInstance from '../services/axiosInstance';
import { consumeReturnPath } from '../utils/authStorage';
import { isUserPermittedForDashboard, getOnboardingRedirectPath, getRoleDashboardPath } from '../utils/dashboardAccess';
import { isDesktopApp } from '../desktop/isDesktopApp';
import { WovenBorder } from '../desktop/HighlandScene';
import LoginBackdrop, { useLoginTheme } from '../login/LoginBackdrop';
import { PHASES, addisHour, greetingOf, phaseOf } from '../login/skyTime';

const MotionBox = motion(Box);
const NAVY = '#0B2545';
const GOLD = '#D99A00';
const GOLD_TEXT = '#8A6100'; // dark enough to read on white
const SERIF = "Georgia, 'Times New Roman', serif";
const EMAIL_KEY = 'te-login-email';
const PHASE_ICONS = { morning: FiSunrise, day: FiSun, evening: FiSunset, night: FiMoon };
const PHASE_NAMES = { morning: 'Sunrise', day: 'Daytime', evening: 'Sunset', night: 'Night' };

// Only the email is remembered, and only when asked; never the password.
const savedEmail = () => { try { return localStorage.getItem(EMAIL_KEY) || ''; } catch { return ''; } };
const rememberEmail = (email) => {
  try { if (email) localStorage.setItem(EMAIL_KEY, email); else localStorage.removeItem(EMAIL_KEY); } catch { /* storage blocked */ }
};

const field = {
  h: '50px', fontSize: '15px', color: NAVY, bg: '#F5F7FA', borderColor: '#D5DCE6', borderRadius: '10px',
  _placeholder: { color: '#68758A' }, _hover: { borderColor: '#A9B5C6' },
  _focusVisible: { borderColor: GOLD, bg: 'white', boxShadow: '0 0 0 3px rgba(217,154,0,0.22)' },
};

export default function LoginPage() {
  const [email, setEmail] = useState(savedEmail);
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(() => Boolean(savedEmail()));
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [leaving, setLeaving] = useState(false); // signed in; the dashboard is opening
  const [showPassword, setShowPassword] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [pickedPhase, setPickedPhase] = useState(null);
  const [theme, onTooSlow, today] = useLoginTheme();
  const [mode, setMode] = useState('login'); // 'visit', 'fly' and 'journey' belong to the 3D tower
  const [wide] = useMediaQuery('(min-width: 62em)');
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const shake = useAnimationControls();
  const reduce = useReducedMotion();
  const navigate = useNavigate();
  const toast = useToast();
  const setCurrentUser = useUserStore((state) => state.setCurrentUser);
  const redirectAfterLogin = (path) => navigate(path, { replace: true });

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    // Ready to type on a computer; on a phone this would open the keyboard at once.
    if (window.matchMedia?.('(pointer: fine)').matches) (savedEmail() ? passwordRef : emailRef).current?.focus({ preventScroll: true });
    return () => clearInterval(t);
  }, []);

  const hour = addisHour(now);
  const livePhase = phaseOf(hour);
  const phase = pickedPhase || livePhase;
  const greeting = greetingOf(hour);
  const clock = `${String(hour).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`;
  const lightSky = phase === 'morning' || phase === 'day';
  const living = theme !== 'classic'; // has a sky to choose
  const onLight = theme === 'highlands' && lightSky;
  const ink = onLight ? NAVY : 'white';
  const visiting = theme === 'tower' && mode !== 'login';
  const hiding = passwordFocused && Boolean(password) && !showPassword;

  const fail = (message) => {
    setError(message);
    if (!reduce) shake.start({ x: [0, -10, 9, -6, 4, 0], transition: { duration: 0.45 } });
  };

  const handleLogin = async (event) => {
    event?.preventDefault();
    if (isLoggingIn || leaving) return;
    setError('');

    try {
      setIsLoggingIn(true);
      const response = await axiosInstance.post(
        '/users/login',
        { email: email.trim(), password },
        { skipAuth: true, skipAuthRedirect: true }
      );

      if (!response.data.success) {
        fail(response.data.message || 'Could not sign you in. Please try again.');
        return;
      }

      const { user, token } = response.data;
      const userWithToken = { ...user, token };
      setLeaving(true);
      rememberEmail(remember ? email.trim() : '');
      setCurrentUser(userWithToken);

      if (!isUserPermittedForDashboard(userWithToken)) {
        redirectAfterLogin(getOnboardingRedirectPath(userWithToken));
      } else {
        const returnPath = consumeReturnPath({ _id: user._id, role: normalizeRole(user.role) });
        redirectAfterLogin(returnPath || getRoleDashboardPath(user.role));
      }

      toast({ title: 'Welcome back!', status: 'success', duration: 3000, isClosable: true });
    } catch (err) {
      setLeaving(false);
      fail(err.response
        ? err.response.data?.message || 'Could not sign you in. Please try again.'
        : 'Could not reach the portal. Check your internet connection and try again.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const checkCaps = (e) => setCapsLock(Boolean(e.getModifierState?.('CapsLock')));

  return (
    <Box position="relative" minH="100dvh" bg={NAVY} overflow="hidden">
      <LoginBackdrop theme={theme} today={today} greeting={greeting} phase={phase} hiding={hiding} picked={Boolean(pickedPhase)} hour={hour + now.getUTCMinutes() / 60}
        mode={mode} setMode={setMode} wide={wide} held={isLoggingIn || leaving} onFail={() => { setMode('login'); onTooSlow(); }} />

      <Flex position="relative" minH="100dvh" maxW="1240px" mx="auto" px={{ base: 4, md: 8 }} py={{ base: 6, md: 8 }}
        direction={{ base: 'column', lg: 'row' }} align="center" justify={{ base: 'center', lg: 'space-between' }} gap={{ base: 5, lg: 12 }}
        pointerEvents="none" sx={{ '& > *': { pointerEvents: visiting ? 'none' : 'auto' } }}
        opacity={visiting ? 0 : 1} visibility={visiting ? 'hidden' : 'visible'} transition="opacity .5s ease, visibility .5s">

        {/* Greeting */}
        <MotionBox flex={{ lg: 1 }} maxW="560px" color={ink} textAlign={{ base: 'center', lg: 'left' }} mb={{ lg: '16vh' }} sx={{ transition: 'color 1.2s ease' }}
          initial={reduce ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }}>
          <Text lang="am" fontSize={{ base: '17px', md: '24px' }} fontWeight="600">{greeting.am}</Text>
          <Text as="h1" fontFamily={SERIF} fontSize={{ base: '34px', md: '52px', xl: '64px' }} fontWeight="700" lineHeight="1.08" mt={1}>{greeting.en}.</Text>
          <Text display={{ base: 'none', md: 'block' }} fontSize="18px" mt={4} lineHeight="1.6" fontWeight="500">Your team, your tasks and your day are waiting for you.</Text>
          <HStack mt={{ base: 3, md: 6 }} spacing={3} justify={{ base: 'center', lg: 'flex-start' }}>
            {living && <HStack spacing={1} p={1} borderRadius="full" bg={onLight ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.14)'} role="group" aria-label="Choose the sky">
              {PHASES.map((p) => (
                <Tooltip key={p} label={p === livePhase ? `${PHASE_NAMES[p]} (now)` : PHASE_NAMES[p]} hasArrow>
                  <IconButton aria-label={`Show ${PHASE_NAMES[p].toLowerCase()}`} aria-pressed={phase === p} icon={<Icon as={PHASE_ICONS[p]} />} size="sm" isRound variant="ghost"
                    color={phase === p ? NAVY : ink} bg={phase === p ? '#FFD27A' : 'transparent'} _hover={{ bg: phase === p ? '#FFD27A' : 'whiteAlpha.400' }}
                    onClick={() => setPickedPhase(p === livePhase ? null : p)} />
                </Tooltip>
              ))}
            </HStack>}
            <Text fontSize="13px" fontWeight="600">Addis Ababa · {clock}</Text>
          </HStack>
          {today.online > 0 && (
            <HStack mt={3} spacing={2} justify={{ base: 'center', lg: 'flex-start' }}>
              <Box boxSize="9px" borderRadius="2px" bg="#FFB640" boxShadow="0 0 8px #FFB640" aria-hidden="true" />
              <Text fontSize="13px" fontWeight="600">{today.online === 1 ? '1 colleague is online' : `${today.online} colleagues are online`}{theme === 'tower' ? `: ${today.online === 1 ? 'the golden window' : 'the golden windows'}` : ''}</Text>
            </HStack>
          )}
          {today.celebration && (
            <Box mt={4} display="inline-block" bg="#FFD27A" color={NAVY} borderRadius="14px" px={4} py={2.5} maxW="460px" textAlign="left" boxShadow="0 10px 30px rgba(3,10,24,0.35)" role="status">
              <Text fontSize="13px" fontWeight="600">We are celebrating today</Text>
              {today.celebration.text && <Text fontFamily={SERIF} fontSize="18px" fontWeight="700" lineHeight="1.3">{today.celebration.text}</Text>}
            </Box>
          )}
          {theme === 'tower' && (
            <Flex mt={{ base: 3, md: 6 }} gap={{ base: 2, md: 3 }} wrap="wrap" justify={{ base: 'center', lg: 'flex-start' }}>
            <Button h={{ base: '42px', md: '48px' }} px={{ base: 3.5, md: 6 }} fontSize={{ base: '14px', md: '16px' }} leftIcon={<FiMap />} bg="#FFD27A" color={NAVY} _hover={{ bg: '#FFDF9F' }} borderRadius="full" boxShadow="0 10px 30px rgba(3,10,24,0.35)" onClick={() => setMode('visit')}>
              Visit the tower
            </Button>
            <Button h={{ base: '42px', md: '48px' }} px={{ base: 3.5, md: 6 }} fontSize={{ base: '14px', md: '16px' }} leftIcon={<FiCoffee />} bg="rgba(7,20,42,0.55)" color="white" border="1px solid" borderColor="whiteAlpha.500" _hover={{ bg: 'rgba(7,20,42,0.8)' }} borderRadius="full" onClick={() => setMode('journey')}>
              Follow a coffee bean
            </Button>
            </Flex>
          )}
        </MotionBox>

        {/* Sign-in card */}
        <MotionBox w="full" maxW="420px" flexShrink={0} initial={reduce ? false : { opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.12 }}>
          <MotionBox animate={shake} bg="white" borderRadius="22px" overflow="hidden" boxShadow="0 30px 80px rgba(5,15,36,0.45)">
            {/* Company logo */}
            <Box textAlign="center" pt={5} pb={4} color="white" bg="linear-gradient(135deg, #0B2545 0%, #13345F 100%)">
              <HStack justify="center" spacing={2.5} align="center">
                <Image src="/logo.png" alt="TradeEthiopia Group" boxSize="54px" objectFit="contain" fallback={<Box />} />
                <Box textAlign="left">
                  <Text color="white" fontFamily="Georgia, serif" fontSize="26px" fontWeight="900" lineHeight="0.88" letterSpacing="0">TradeEthiopia</Text>
                  <Text color="white" fontFamily="Georgia, serif" fontSize="19px" fontWeight="900" lineHeight="1" letterSpacing="0">GROUP</Text>
                  <Box h="1px" bg={GOLD} mt="3px" />
                </Box>
              </HStack>
              <Text fontSize="11px" color={GOLD} fontWeight="800" mt={2}>Connecting Markets, Empowering Business</Text>
            </Box>
            <WovenBorder bgColor={NAVY} />

            <Box px={{ base: 5, md: 8 }} pt={6} pb={6}>
              <Text as="h2" fontFamily={SERIF} fontSize="24px" fontWeight="700" color={NAVY}>Welcome back</Text>
              <Text fontSize="14px" color="#56647A" mt={1} mb={5}>Sign in to continue to your dashboard.</Text>

              <form onSubmit={handleLogin}>
                <FormControl mb={4}>
                  <FormLabel htmlFor="email" fontSize="13px" fontWeight="600" color={NAVY} mb={1.5}>Email</FormLabel>
                  <InputGroup>
                    <InputLeftElement h="50px" color="#68758A" pointerEvents="none"><FiMail /></InputLeftElement>
                    <Input ref={emailRef} id="email" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }}
                      placeholder="you@example.com" autoComplete="email" {...field} />
                  </InputGroup>
                </FormControl>

                <FormControl mb={3}>
                  <FormLabel htmlFor="password" fontSize="13px" fontWeight="600" color={NAVY} mb={1.5}>Password</FormLabel>
                  <InputGroup>
                    <InputLeftElement h="50px" color="#68758A" pointerEvents="none"><FiLock /></InputLeftElement>
                    <Input ref={passwordRef} id="password" type={showPassword ? 'text' : 'password'} value={password}
                      onChange={(e) => { setPassword(e.target.value); setError(''); }} onFocus={() => setPasswordFocused(true)}
                      onBlur={() => { setPasswordFocused(false); setCapsLock(false); }} onKeyDown={checkCaps} onKeyUp={checkCaps}
                      placeholder="Your password" autoComplete="current-password" sx={{ '&::-ms-reveal': { display: 'none' } }} {...field} />
                    <InputRightElement h="50px">
                      <IconButton aria-label={showPassword ? 'Hide password' : 'Show password'} icon={showPassword ? <FiEyeOff /> : <FiEye />}
                        variant="ghost" size="sm" color="#56647A" _hover={{ bg: '#E8EDF4' }} onMouseDown={(e) => e.preventDefault()} onClick={() => setShowPassword((v) => !v)} />
                    </InputRightElement>
                  </InputGroup>
                  {capsLock && <Text fontSize="12.5px" color={GOLD_TEXT} fontWeight="600" mt={1.5} role="status">Caps Lock is on.</Text>}
                </FormControl>

                <Flex align="center" justify="space-between" mb={4} gap={3}>
                  <Checkbox size="sm" colorScheme="yellow" borderColor="#8593A8" isChecked={remember} onChange={(e) => setRemember(e.target.checked)}>
                    <Text fontSize="13px" color="#46546A">Remember my email</Text>
                  </Checkbox>
                  <Button variant="link" size="sm" fontSize="13px" color={GOLD_TEXT} fontWeight="600" aria-expanded={showHelp} onClick={() => setShowHelp((v) => !v)}>Forgot password?</Button>
                </Flex>

                <Collapse in={showHelp} animateOpacity>
                  <Text fontSize="13px" color="#46546A" bg="#FBF6E9" borderRadius="10px" p={3} mb={4} lineHeight="1.55">
                    Ask HR to set a new password for you, then sign in here with it.
                  </Text>
                </Collapse>

                <Box role="alert">
                  {error && (
                    <HStack align="flex-start" bg="#FDECEC" color="#9B1C1C" borderRadius="10px" p={3} mb={4} fontSize="13.5px" spacing={2.5}>
                      <Icon as={FiAlertCircle} mt="3px" flexShrink={0} /><Text>{error}</Text>
                    </HStack>
                  )}
                </Box>

                <Button type="submit" w="full" h="52px" bg={NAVY} color="white" borderRadius="10px" fontSize="16px" fontWeight="700" data-group
                  rightIcon={<Icon as={FiArrowRight} transition="transform .2s" _groupHover={{ transform: 'translateX(4px)' }} />}
                  _hover={{ bg: '#13345F', boxShadow: '0 12px 28px rgba(11,37,69,0.32)', _disabled: { bg: NAVY, boxShadow: 'none' } }} _active={{ bg: '#081B33' }}
                  isLoading={isLoggingIn || leaving} loadingText="Signing in" isDisabled={!email.trim() || !password}>
                  Sign in
                </Button>
              </form>

              <Text textAlign="center" mt={5} fontSize="13px" color="#56647A">Accounts are created by HR. Need one? Ask HR.</Text>
              {!isDesktopApp() && (
                <Flex justify="center" mt={2}>
                  <HStack as={RouterLink} to="/desktop-app" fontSize="13px" color={GOLD_TEXT} fontWeight="600" spacing={1.5} _hover={{ textDecoration: 'underline' }}>
                    <FiMonitor /><Text>Get the desktop app</Text>
                  </HStack>
                </Flex>
              )}
            </Box>
          </MotionBox>
        </MotionBox>
      </Flex>
    </Box>
  );
}
