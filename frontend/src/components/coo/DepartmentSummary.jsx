import { useEffect, useState } from 'react';
import { Box, Flex, Heading, HStack, Icon, SimpleGrid, Skeleton, Stack, Text, useColorModeValue } from '@chakra-ui/react';
import { FiDollarSign, FiHeart, FiUsers } from 'react-icons/fi';
import axiosInstance from '../../services/axiosInstance';
import { Card, compactMoney, useCooColors } from './cooUi';

// Headline figures that describe a whole department rather than one employee.
const HEADLINES = {
  Finance: ['Total Revenue', 'Total Expenses', 'Net Profit'],
  'Customer Success': ['Total Customers', 'New Customers', 'Incomplete Training'],
  HR: ['New Hires', 'Resignations', 'Attendance & Punctuality'],
};

const DEPT_STYLE = {
  Finance: { icon: FiDollarSign, gradient: 'linear(to-r, teal.400, cyan.500)', color: 'teal.500', bgLight: 'teal.50', bgDark: 'rgba(45, 212, 191, 0.14)' },
  'Customer Success': { icon: FiHeart, gradient: 'linear(to-r, blue.400, indigo.500)', color: 'blue.500', bgLight: 'blue.50', bgDark: 'rgba(59, 130, 246, 0.14)' },
  HR: { icon: FiUsers, gradient: 'linear(to-r, purple.400, pink.500)', color: 'purple.500', bgLight: 'purple.50', bgDark: 'rgba(168, 85, 247, 0.14)' },
};

const show = (value, { format }) => {
  if (format === 'currency') return value < 0 ? `-${compactMoney(-value)}` : compactMoney(value);
  return `${Number(value.toFixed(1)).toLocaleString()}${format === 'percent' ? '%' : ''}`;
};
const monthName = (key) => new Date(`${key}-01`).toLocaleDateString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const DepartmentSummary = () => {
  const { muted, elevated, border } = useCooColors();
  const isDark = useColorModeValue(false, true);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    axiosInstance.get('/coo-dashboard/kpis')
      .then((response) => active && setData(response.data))
      .catch(() => active && setFailed(true));
    return () => { active = false; };
  }, []);

  if (failed) return null;
  if (!data) {
    return (
      <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4}>
        {[1, 2, 3].map((i) => <Skeleton key={i} h="210px" borderRadius="xl" />)}
      </SimpleGrid>
    );
  }

  const cards = Object.entries(HEADLINES).map(([department, names]) => ({
    department,
    figures: names.map((name) => {
      const kpi = data.definitions.find((d) => d.department === department && d.name === name);
      const rows = data.rows
        .filter((r) => r.kpiId === kpi?.id && (r.granularity || 'month') === 'month')
        .sort((a, b) => b.key.localeCompare(a.key));
      return rows.length ? { name, kpi, latest: rows[0] } : null;
    }).filter(Boolean),
  })).filter((card) => card.figures.length);

  return (
    <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4}>
      {cards.map(({ department, figures }) => {
        const style = DEPT_STYLE[department] || DEPT_STYLE.Finance;
        return (
          <Card key={department} interactive accentTop={style.gradient}>
            <HStack spacing={3} mb={4}>
              <Flex
                w="36px"
                h="36px"
                borderRadius="xl"
                bg={isDark ? style.bgDark : style.bgLight}
                color={style.color}
                align="center"
                justify="center"
                flexShrink={0}
              >
                <Icon as={style.icon} boxSize={4.5} />
              </Flex>
              <Box minW={0}>
                <Heading as="h2" size="sm" fontWeight="800" letterSpacing="-0.01em">{department}</Heading>
                <Text fontSize="xs" color={muted}>Latest monthly headline</Text>
              </Box>
            </HStack>

            <Stack spacing={2.5}>
              {figures.map(({ name, kpi, latest }) => (
                <Flex
                  key={name}
                  justify="space-between"
                  align="center"
                  gap={3}
                  px={3}
                  py={2}
                  borderRadius="xl"
                  bg={elevated}
                  border="1px solid"
                  borderColor={border}
                >
                  <Box minW={0}>
                    <Text fontSize="xs" fontWeight="700" noOfLines={1}>{name}</Text>
                    <Text fontSize="11px" color={muted}>{monthName(latest.key)}</Text>
                  </Box>
                  <Text fontWeight="800" fontSize="sm" whiteSpace="nowrap" fontVariantNumeric="tabular-nums">
                    {show(latest.actual, kpi)}
                  </Text>
                </Flex>
              ))}
            </Stack>

            {department === 'Finance' && (
              <Text fontSize="11px" color={muted} mt={3}>
                Profit only counts expenses and payroll that have been entered.
              </Text>
            )}
          </Card>
        );
      })}
    </SimpleGrid>
  );
};

export default DepartmentSummary;
