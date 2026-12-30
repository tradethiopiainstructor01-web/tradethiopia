import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  Box,
  Table,
  Thead,
  Tbody,
  Tr,
  Th,
  Td,
  Button,
  Input,
  Select,
  Textarea,
  Badge,
  IconButton,
  Flex,
  Text,
  Heading,
  useColorModeValue,
  SimpleGrid,
  VStack,
  HStack,
  Divider,
  Tooltip,
  Menu,
  MenuButton,
  MenuList,
  MenuItem,
  Checkbox,
  FormControl,
  FormLabel,
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
  Image,
  Icon,
  useToast,
  Tag,
  TagLabel,
  TagLeftIcon,
  Collapse,
  Portal
} from '@chakra-ui/react';
import { AddIcon, EditIcon, DeleteIcon, CheckIcon, CloseIcon, InfoIcon, SettingsIcon, DragHandleIcon } from '@chakra-ui/icons';
import { todayInEthiopia, earliestSaleDate, saleDateProblem } from '../../utils/saleDate';
import {
  Drawer,
  DrawerBody,
  DrawerFooter,
  DrawerHeader,
  DrawerOverlay,
  DrawerContent,
  DrawerCloseButton,
  useDisclosure,
  AlertDialog,
  AlertDialogBody,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogContent,
  AlertDialogOverlay
} from '@chakra-ui/react';
import {
  FiUploadCloud,
  FiTrash2,
  FiEye,
  FiCreditCard,
  FiCheckCircle,
  FiAlertCircle,
  FiDownload,
  FiFileText,
  FiAward,
  FiMessageSquare,
  FiSend,
  FiExternalLink,
  FiChevronDown,
  FiCheck
} from 'react-icons/fi';
import CustomerIdentityFields from './CustomerIdentityFields';
import ETHIOPIAN_BANKS from '../../utils/ethiopianBanks';
import { applyCustomerChange, getMissingSalesFields, splitPersonName } from '../../utils/personName';
import { withDocuments } from '../../utils/salesDocuments';
import { sendCustomerSms } from '../../services/customerService';

const processImageFile = (file) => {
  return new Promise((resolve, reject) => {
    if (!file) return resolve('');
    if (!file.type || !file.type.startsWith('image/')) {
      return reject(new Error('Please upload a valid image file (JPEG, PNG, WEBP).'));
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new window.Image();
      img.onload = () => {
        const maxDim = 900;
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.82);
        resolve(compressedBase64);
      };
      img.onerror = () => reject(new Error('Failed to parse image.'));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
};

const ImageUploadCard = ({
  label,
  subtitle = 'PNG, JPG or WEBP',
  buttonLabel = 'Upload Photo',
  value,
  onChange,
  onRemove,
  onPreview,
  isRequired = false
}) => {
  const fileInputRef = useRef(null);
  const busyRef = useRef(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const toast = useToast();
  const borderColor = useColorModeValue('gray.300', 'gray.600');
  const bg = useColorModeValue('gray.50', 'gray.700');

  const acceptImage = async (file) => {
    if (!file || busyRef.current) return;
    busyRef.current = true;
    setIsProcessing(true);
    try {
      onChange(await processImageFile(file));
    } catch (err) {
      toast({ title: err.message || 'Failed to upload image', status: 'error', isClosable: true });
    } finally {
      busyRef.current = false;
      setIsProcessing(false);
    }
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    void acceptImage(file);
  };

  const handlePaste = (event) => {
    const imageItem = Array.from(event.clipboardData?.items || [])
      .find((item) => item.kind === 'file' && item.type.startsWith('image/'));
    const file = imageItem?.getAsFile()
      || Array.from(event.clipboardData?.files || []).find((item) => item.type.startsWith('image/'));
    if (!file) return;
    event.preventDefault();
    event.stopPropagation();
    void acceptImage(file);
  };

  return (
    <Box
      borderWidth="1px"
      borderColor={value ? 'green.400' : borderColor}
      borderRadius="xl"
      p={3}
      bg={bg}
      minW={0}
      tabIndex={0}
      role="group"
      aria-label={label + '. Select this card and paste an image with Ctrl+V or Command+V.'}
      aria-busy={isProcessing}
      onPaste={handlePaste}
      onClick={(event) => {
        if (!event.target.closest('button, input')) event.currentTarget.focus();
      }}
      _focusVisible={{ outline: '2px solid', outlineColor: 'teal.500', outlineOffset: '2px' }}
      _focusWithin={{ borderColor: 'teal.500', boxShadow: '0 0 0 1px var(--chakra-colors-teal-500)' }}
    >
      <Flex justify="space-between" align="start" mb={3} gap={2} flexWrap="wrap">
        <Text fontSize="xs" fontWeight="bold" title={label} overflowWrap="anywhere">
          {label} {isRequired && <Text as="span" color="red.500">*</Text>}
        </Text>
        {value && (
          <Badge colorScheme="green" fontSize="2xs" borderRadius="full" px={1.5} flexShrink={0}>
            Uploaded
          </Badge>
        )}
      </Flex>
      {value ? (
        <VStack spacing={2} align="center">
          <Box
            w="100%"
            h="150px"
            borderRadius="md"
            overflow="hidden"
            bg="blackAlpha.100"
            display="flex"
            alignItems="center"
            justifyContent="center"
            cursor="pointer"
            onClick={() => onPreview && onPreview(value, label)}
          >
            <Image src={value} alt={label} maxH="100%" maxW="100%" objectFit="contain" />
          </Box>
          <Flex gap={2} w="100%" flexWrap="wrap">
            <Button
              size="xs"
              variant="outline"
              colorScheme="teal"
              leftIcon={<Icon as={FiUploadCloud} />}
              onClick={() => fileInputRef.current?.click()}
              flex="1 0 auto"
              isDisabled={isProcessing}
            >
              Change
            </Button>
            <Button
              size="xs"
              variant="outline"
              colorScheme="blue"
              leftIcon={<Icon as={FiEye} />}
              onClick={() => onPreview && onPreview(value, label)}
              flex="1 0 auto"
              isDisabled={isProcessing}
            >
              View
            </Button>
            <Button
              size="xs"
              variant="outline"
              colorScheme="red"
              leftIcon={<Icon as={FiTrash2} />}
              onClick={onRemove}
              flex="1 0 auto"
              isDisabled={isProcessing}
            >
              Remove
            </Button>
          </Flex>
        </VStack>
      ) : (
        <VStack
          spacing={2}
          py={4}
          borderWidth="1px"
          borderStyle="dashed"
          borderColor={borderColor}
          borderRadius="md"
          cursor="pointer"
          _hover={{ borderColor: 'teal.500', bg: 'teal.50' }}
          transition="all 0.2s"
          onClick={() => fileInputRef.current?.click()}
        >
          <Icon as={FiUploadCloud} boxSize={7} color="gray.400" />
          <Text fontSize="2xs" color="gray.500" textAlign="center">
            {subtitle}
          </Text>
          <Button size="xs" colorScheme="blue" variant="outline" isDisabled={isProcessing} onClick={() => fileInputRef.current?.click()}>
            {buttonLabel}
          </Button>
        </VStack>
      )}
      <Text fontSize="xs" color="gray.500" mt={3} textAlign="center" aria-live="polite">
        {isProcessing ? 'Processing image...' : 'Click this card, then Ctrl+V / Command+V to paste an image'}
      </Text>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />
    </Box>
  );
};

const TABLE_PREF_KEY = 'salesFollowupCustomerTablePrefs';
const TABLE_PREF_VERSION = 7;
const SMS_CATEGORIES = [
  {
    key: 'Training',
    label: 'Training',
    template: (name) => `Hello ${name || 'Customer'}, thank you for contacting Trade Ethiopia. We offer practical, market-leading training programs to accelerate your career and business. Contact us to learn more!`
  },
  {
    key: 'E-Commerce',
    label: 'E-Commerce',
    template: (name) => `Hello ${name || 'Customer'}, thank you for reaching out to Trade Ethiopia E-Commerce. Start, manage, and scale your online business with our expert tools and training. Contact us for details!`
  },
  {
    key: 'Product',
    label: 'Product',
    template: (name) => `Hello ${name || 'Customer'}, thank you for your interest in Trade Ethiopia products. We connect you with verified quality products and supply networks. Reply to this message for details!`
  },
  {
    key: 'Ensira',
    label: 'Ensira',
    template: (name) => `Hello ${name || 'Customer'}, thank you for contacting Ensira / Trade Ethiopia. Discover verified job matchmaking, recruitment, and agribusiness opportunities with us. Reach out to get started!`
  },
  {
    key: 'consultancy',
    label: 'consultancy',
    template: (name) => `Hello ${name || 'Customer'}, thank you for reaching out to Trade Ethiopia Consultancy. Our specialists offer business strategy, market expansion, and trade advisory. Contact us to schedule a session!`
  }
];

const FOLLOWUP_STATUS_OPTIONS = [
  'Pending',
  'Prospect',
  'Completed',
  'Scheduled',
  'Cancelled'
];

const CALL_STATUS_OPTIONS = [
  'Called',
  'Not Called',
  'Busy',
  'No Answer',
  'Callback',
  '2x Called'
];

const DEFAULT_COLUMNS = [
  { key: 'customerName', label: 'Customer', fullLabel: 'Customer Name', width: 140, required: true },
  { key: 'gender', label: 'Gender', fullLabel: 'Gender', width: 85, required: true },
  { key: 'contactTitle', label: 'Training', fullLabel: 'Training Title', width: 135 },
  { key: 'phone', label: 'Phone', fullLabel: 'Phone', width: 105, required: true },
  { key: 'callStatus', label: 'Call', fullLabel: 'Call Status', width: 90 },
  { key: 'followupStatus', label: 'Status', fullLabel: 'Follow-up Status', width: 95 },
  { key: 'schedulePreference', label: 'Schedule', fullLabel: 'Schedule', width: 85 },
  { key: 'packageScope', label: 'Scope', fullLabel: 'Package Scope', width: 75 },
  { key: 'date', label: 'Date', fullLabel: 'Date', width: 85 },
  { key: 'email', label: 'Email', fullLabel: 'Email', width: 130 },
  { key: 'note', label: 'Notes', fullLabel: 'Notes', width: 115 },
  { key: 'actions', label: 'Actions', fullLabel: 'Actions', width: 85, required: true }
];

const getDefaultColumnPrefs = () => ({
  version: TABLE_PREF_VERSION,
  order: DEFAULT_COLUMNS.map(column => column.key),
  hidden: [],
  widths: DEFAULT_COLUMNS.reduce((acc, column) => ({ ...acc, [column.key]: column.width }), {})
});

const createEmptyCustomer = () => ({
  customerName: '',
  firstName: '',
  lastName: '',
  grandfatherName: '',
  gender: '',
  contactTitle: '',
  phone: '',
  sms: '',
  callStatus: 'Not Called',
  followupStatus: 'Pending',
  schedulePreference: 'Regular',
  email: '',
  note: '',
  supervisorComment: '',
  packageScope: 'Local',
  passportPhoto: '',
  nationalIdFrontImage: '',
  nationalIdBackImage: '',
  paymentScreenshot: '',
  paymentOption: 'Full Payment',
  paymentBank: '',
  fsNumber: ''
});

const readColumnPrefs = () => {
  const defaults = getDefaultColumnPrefs();

  try {
    const saved = JSON.parse(localStorage.getItem(TABLE_PREF_KEY) || 'null');
    if (!saved) return defaults;
    if (saved.version !== TABLE_PREF_VERSION) return defaults;

    const knownKeys = DEFAULT_COLUMNS.map(column => column.key);
    const savedOrder = Array.isArray(saved.order) ? saved.order.filter(key => knownKeys.includes(key)) : [];
    const order = [...savedOrder, ...knownKeys.filter(key => !savedOrder.includes(key))];
    const hidden = Array.isArray(saved.hidden)
      ? saved.hidden.filter(key => knownKeys.includes(key) && !DEFAULT_COLUMNS.find(column => column.key === key)?.required)
      : [];

    return {
      order,
      hidden,
      version: TABLE_PREF_VERSION,
      widths: { ...defaults.widths, ...(saved.widths || {}) }
    };
  } catch {
    return defaults;
  }
};

const FollowupCustomerTable = ({ customers, courses, onDelete, onUpdate, onAdd, isEnisra = false }) => {
  const toast = useToast();

  // List rows carry document markers; load the real images before showing or editing them.
  const loadDocuments = async (customer) => {
    try {
      return await withDocuments(customer);
    } catch {
      toast({ title: 'Could not load documents', description: 'Check your connection and try again.', status: 'error', isClosable: true });
      return null;
    }
  };
  const [editingCell, setEditingCell] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [isStatusWarningOpen, setIsStatusWarningOpen] = useState(false);
  const [pendingStatusChange, setPendingStatusChange] = useState(null);
  const [isCompletionProofOpen, setIsCompletionProofOpen] = useState(false);
  const [completionProofData, setCompletionProofData] = useState(null);
  const [isCompletingSale, setIsCompletingSale] = useState(false);
  const [fullImageModal, setFullImageModal] = useState({ isOpen: false, src: '', title: '', subtitle: '' });
  const [addingRow, setAddingRow] = useState(false);
  const [newCustomerData, setNewCustomerData] = useState(createEmptyCustomer);
  const addFormRef = useRef(null);
  const nameInputRef = useRef(null);
  const [updatedCustomers, setUpdatedCustomers] = useState(new Set());
  const [drawerCustomer, setDrawerCustomer] = useState(null);
  const [editModalCustomer, setEditModalCustomer] = useState(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [customerToDelete, setCustomerToDelete] = useState(null);
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const deleteCancelRef = useRef(null);

  // SMS Modal State
  const [smsModal, setSmsModal] = useState({
    isOpen: false,
    customer: null,
    phone: '',
    category: 'Training',
    body: '',
    sending: false
  });

  const handleOpenSmsModal = (customer, categoryKey = 'Training') => {
    const categoryObj = SMS_CATEGORIES.find(c => c.key === categoryKey) || SMS_CATEGORIES[0];
    const initialBody = categoryObj.template(customer?.customerName || '');
    setSmsModal({
      isOpen: true,
      customer,
      phone: customer?.phone || '',
      category: categoryKey,
      body: initialBody,
      sending: false
    });
  };

  const handleCloseSmsModal = () => {
    setSmsModal(prev => ({ ...prev, isOpen: false, sending: false }));
  };

  const handleSmsCategoryChange = (newCategory) => {
    const categoryObj = SMS_CATEGORIES.find(c => c.key === newCategory) || SMS_CATEGORIES[0];
    const newBody = categoryObj.template(smsModal.customer?.customerName || '');
    setSmsModal(prev => ({
      ...prev,
      category: newCategory,
      body: newBody
    }));
  };

  const handleSendSms = async () => {
    if (!smsModal.customer) return;
    const customerId = smsModal.customer._id || smsModal.customer.id;
    if (!smsModal.phone?.trim()) {
      toast({
        title: 'Phone number required',
        description: 'Please provide a valid phone number for the customer.',
        status: 'warning',
        duration: 3000,
        isClosable: true
      });
      return;
    }
    if (!smsModal.body?.trim()) {
      toast({
        title: 'Message required',
        description: 'Please write an SMS message to send.',
        status: 'warning',
        duration: 3000,
        isClosable: true
      });
      return;
    }

    setSmsModal(prev => ({ ...prev, sending: true }));
    try {
      if (smsModal.phone.trim() !== (smsModal.customer.phone || '').trim()) {
        await onUpdate(customerId, { phone: smsModal.phone.trim() });
      }

      const result = await sendCustomerSms(customerId, {
        body: smsModal.body.trim()
      });

      const updatedNote = smsModal.customer.note
        ? `${smsModal.customer.note}\n\nSMS sent to ${smsModal.phone.trim()} (${smsModal.category}): ${smsModal.body.trim()}`
        : `SMS sent to ${smsModal.phone.trim()} (${smsModal.category}): ${smsModal.body.trim()}`;

      onUpdate(customerId, {
        note: updatedNote,
        productInterest: smsModal.category,
        sms: smsModal.category
      });

      toast({
        title: result?.providerConfigured ? 'SMS Sent' : 'SMS Logged',
        description: result?.providerConfigured 
          ? `SMS successfully sent to ${smsModal.phone.trim()}` 
          : `SMS recorded to customer activity for ${smsModal.phone.trim()}`,
        status: 'success',
        duration: 4000,
        isClosable: true
      });

      setSmsModal(prev => ({ ...prev, isOpen: false, sending: false }));
    } catch (err) {
      toast({
        title: 'Failed to send SMS',
        description: err.response?.data?.message || err.message || 'Could not send SMS.',
        status: 'error',
        duration: 4000,
        isClosable: true
      });
      setSmsModal(prev => ({ ...prev, sending: false }));
    }
  };

  const handleOpenNativeSms = () => {
    if (!smsModal.phone?.trim()) {
      toast({
        title: 'Phone number required',
        description: 'Please enter a phone number first.',
        status: 'warning',
        duration: 3000,
        isClosable: true
      });
      return;
    }
    const cleanPhone = smsModal.phone.replace(/[^\d+]/g, '');
    const separator = /iPad|iPhone|iPod/.test(navigator.userAgent) ? '&' : '?';
    window.location.href = `sms:${cleanPhone}${separator}body=${encodeURIComponent(smsModal.body.trim())}`;
  };

  const [columnPrefs, setColumnPrefs] = useState(readColumnPrefs);
  const [draggedColumn, setDraggedColumn] = useState(null);
  const [dragOverColumn, setDragOverColumn] = useState(null);
  const { isOpen, onOpen, onClose } = useDisclosure();
  const warningCancelRef = useRef(null);
  const resizeRef = useRef(null);

  const userToken = localStorage.getItem('userToken');
  const userRole = localStorage.getItem('userRole') || 'agent';
  const headerColor = useColorModeValue('teal.800', 'teal.200');
  const rowHoverBg = useColorModeValue('gray.50', 'whiteAlpha.100');

  // Pagination state for ultra-fast rendering with large customer datasets
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    setCurrentPage(1);
  }, [customers?.length]);

  const totalItems = customers?.length || 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  const paginatedCustomers = useMemo(() => {
    if (!Array.isArray(customers)) return [];
    const start = (safeCurrentPage - 1) * pageSize;
    return customers.slice(start, start + pageSize);
  }, [customers, safeCurrentPage, pageSize]);

  const handleOpenEditModal = async (listCustomer) => {
    if (!listCustomer) return;
    const customer = await loadDocuments(listCustomer);
    if (!customer) return;
    setEditModalCustomer({
      ...customer,
      customerName: customer.customerName || '',
      ...splitPersonName(customer, customer.customerName),
      gender: customer.gender || '',
      contactTitle: customer.contactTitle || customer.courseName || '',
      phone: customer.phone || '',
      sms: customer.sms || '',
      email: customer.email || '',
      callStatus: customer.callStatus || 'Not Called',
      followupStatus: customer.followupStatus || 'Pending',
      schedulePreference: customer.schedulePreference || 'Regular',
      packageScope: customer.packageScope || 'Local',
      passportPhoto: customer.passportPhoto || '',
      nationalIdFrontImage: customer.nationalIdFrontImage || '',
      nationalIdBackImage: customer.nationalIdBackImage || '',
      paymentScreenshot: customer.paymentScreenshot || '',
      paymentOption: customer.paymentOption || 'Full Payment',
      paymentBank: customer.paymentBank || '',
      fsNumber: customer.fsNumber || '',
      note: customer.note || '',
      supervisorComment: customer.supervisorComment || '',
      date: customer.date ? new Date(customer.date).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10)
    });
    setIsEditModalOpen(true);
  };

  const handleCloseEditModal = () => {
    setIsEditModalOpen(false);
    setEditModalCustomer(null);
  };

  const handleEditModalInputChange = (e) => {
    const { name, value } = e.target;
    if (name === 'followupStatus' && value === 'Completed' && editModalCustomer?.followupStatus !== 'Completed') {
      const missingFields = getMissingSalesFields(editModalCustomer);
      if (missingFields.length) {
        toast({ title: 'Required information missing', description: `Please provide: ${missingFields.join(', ')}.`, status: 'warning', duration: 3500, isClosable: true });
        return;
      }
      const completedCustomer = { ...editModalCustomer, followupStatus: 'Completed' };
      setEditModalCustomer(completedCustomer);
      setCompletionProofData({
        isEditModal: true,
        previousStatus: editModalCustomer.followupStatus || 'Pending',
        customer: completedCustomer,
        passportPhoto: completedCustomer.passportPhoto || '',
        nationalIdFrontImage: completedCustomer.nationalIdFrontImage || '',
        nationalIdBackImage: completedCustomer.nationalIdBackImage || '',
        paymentScreenshot: completedCustomer.paymentScreenshot || '',
        paymentOption: completedCustomer.paymentOption || 'Full Payment',
        paymentBank: completedCustomer.paymentBank || 'Commercial Bank of Ethiopia (CBE)',
        fsNumber: completedCustomer.fsNumber || ''
      });
      setIsEditModalOpen(false);
      setIsCompletionProofOpen(true);
      return;
    }
    setEditModalCustomer(prev => {
      if (!prev) return prev;
      const next = applyCustomerChange(prev, name, value);
      if (name === 'contactTitle') {
        const courseDetails = getCourseDetails(value);
        if (courseDetails) {
          next.courseId = courseDetails.id;
          next.coursePrice = courseDetails.price;
        }
      }
      return next;
    });
  };

  const handleSaveEditModal = async () => {
    if (!editModalCustomer) return;
    const targetId = editModalCustomer._id || editModalCustomer.id;
    if (!targetId) return;

    const missingFields = getMissingSalesFields(editModalCustomer);
    if (missingFields.length) {
      toast({ title: 'Required information missing', description: `Please provide: ${missingFields.join(', ')}.`, status: 'warning', duration: 3500, isClosable: true });
      return;
    }

    if (editModalCustomer.followupStatus === 'Completed') {
      if (!editModalCustomer.paymentBank || !editModalCustomer.paymentBank.trim()) {
        toast({
          title: 'Payment Bank Required',
          description: 'Please select a bank for completed followups.',
          status: 'warning',
          duration: 3500,
          isClosable: true
        });
        return;
      }
      if (!editModalCustomer.paymentScreenshot) {
        toast({
          title: 'Payment Screenshot Required',
          description: 'Please upload payment bank slip / screenshot before marking as Completed.',
          status: 'warning',
          duration: 3500,
          isClosable: true
        });
        return;
      }
    }

    const payload = { ...editModalCustomer };
    if (payload.contactTitle) {
      const courseDetails = getCourseDetails(payload.contactTitle, payload.courseId);
      if (courseDetails) {
        payload.coursePrice = courseDetails.price;
        payload.courseId = courseDetails.id;
        if (payload.followupStatus === 'Completed') {
          payload.commission = calculateCommission(courseDetails.name, courseDetails.price);
        }
      }
    }

    const saved = await onUpdate(targetId, payload);
    if (!saved) return;
    setUpdatedCustomers(prev => new Set(prev).add(targetId));
    setTimeout(() => {
      setUpdatedCustomers(prev => {
        const nextSet = new Set(prev);
        nextSet.delete(targetId);
        return nextSet;
      });
    }, 2000);
    handleCloseEditModal();
  };

  const handleDeleteClick = (customer) => {
    setCustomerToDelete(customer);
    setIsDeleteAlertOpen(true);
  };

  const handleConfirmDelete = () => {
    if (customerToDelete) {
      onDelete(customerToDelete._id || customerToDelete.id);
    }
    setIsDeleteAlertOpen(false);
    setCustomerToDelete(null);
  };

  const handleCancelDelete = () => {
    setIsDeleteAlertOpen(false);
    setCustomerToDelete(null);
  };

  useEffect(() => {
    localStorage.setItem(TABLE_PREF_KEY, JSON.stringify(columnPrefs));
  }, [columnPrefs]);

  const formatDate = (dateString) => {
    const options = { year: 'numeric', month: 'short', day: 'numeric' };
    return new Date(dateString).toLocaleDateString(undefined, options);
  };

  const canUserEditField = (field, role) => {
    const normalized = (role || '').toString().trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const isLeadership = [
      'supervisor',
      'admin',
      'superadmin',
      'salesmanager',
      'manager',
      'coo',
      'coo2',
      'ceo'
    ].includes(normalized);
    if (isLeadership) return true;

    // Sales staff and agents can edit all fields except supervisorComment
    return field !== 'supervisorComment';
  };

  // Commission calculation function
  const calculateCommission = (courseName, coursePrice) => {
    // Commission rate: 7%
    const commissionRate = 0.07;
    // Commission tax: 0.075% of commission
    const commissionTaxRate = 0.00075;
    
    // Calculate gross commission
    const price = Number(coursePrice) || 0;
    const grossCommission = price * commissionRate;
    // Calculate commission tax
    const commissionTax = grossCommission * commissionTaxRate;
    // Calculate net commission
    const netCommission = grossCommission - commissionTax;
    
    return {
      grossCommission: parseFloat(grossCommission.toFixed(2)),
      commissionTax: parseFloat(commissionTax.toFixed(2)),
      netCommission: parseFloat(netCommission.toFixed(2))
    };
  };

  // Find course or package by name and get its price
  const getCourseDetails = (courseName, courseId) => {
    if (!Array.isArray(courses)) return null;
    let course = null;
    if (courseId) {
      course = courses.find(c => c._id === courseId);
    }
    if (!course && courseName) {
      course = courses.find(c => c.name === courseName || c.shortName === courseName);
      if (!course) {
        const clean = courseName.toLowerCase().trim();
        const cleanBase = clean.split('(')[0].trim();
        course = courses.find(c => {
          const cName = (c.name || '').toLowerCase().trim();
          const sName = (c.shortName || '').toLowerCase().trim();
          const cBase = cName.split('(')[0].trim();
          const sBase = sName.split('(')[0].trim();
          return (
            cName === clean ||
            sName === clean ||
            cBase === cleanBase ||
            sBase === cleanBase ||
            (cleanBase && (cBase.startsWith(cleanBase) || cleanBase.startsWith(cBase))) ||
            (c.packageNumber && (clean.includes(`package ${c.packageNumber}`) || clean.includes(`package${c.packageNumber}`)))
          );
        });
      }
    }
    return course ? { id: course._id, name: course.name, shortName: course.shortName || course.name, price: Number(course.price) || 0 } : null;
  };

  const getCustomerCoursePrice = (customer) => {
    const courseDetails = getCourseDetails(customer?.contactTitle, customer?.courseId);
    const price = customer?.coursePrice ?? courseDetails?.price;
    const numericPrice = Number(price);

    return Number.isFinite(numericPrice) ? numericPrice : null;
  };

  const formatPrice = (price) => (
    price === null || price === undefined
      ? 'Price not set'
      : `ETB ${Number(price).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  );

  const compactBadgeProps = {
    fontSize: '10px',
    lineHeight: '1.2',
    fontWeight: '700',
    px: 1.5,
    py: 0.5,
    borderRadius: 'full',
    maxW: '100%',
    whiteSpace: 'nowrap'
  };

  const compactSelectProps = {
    size: 'xs',
    fontSize: 'xs',
    h: '26px',
    minH: '26px',
    px: 1
  };

  const columns = DEFAULT_COLUMNS.map(column => {
    let label = column.label;
    let fullLabel = column.fullLabel;
    if (isEnisra && column.key === 'contactTitle') {
      label = 'Package / Course';
      fullLabel = 'Package / Training Course';
    }
    return {
      ...column,
      label,
      fullLabel,
      width: columnPrefs.widths[column.key] || (isEnisra && column.key === 'contactTitle' ? 190 : column.width),
      isVisible: !columnPrefs.hidden.includes(column.key)
    };
  });
  const visibleColumns = columnPrefs.order
    .map(key => columns.find(column => column.key === key))
    .filter(column => column && column.isVisible);

  const toggleColumnVisibility = (key) => {
    const column = DEFAULT_COLUMNS.find(item => item.key === key);
    if (column?.required) return;

    setColumnPrefs(prev => {
      const isHidden = prev.hidden.includes(key);
      return {
        ...prev,
        hidden: isHidden ? prev.hidden.filter(item => item !== key) : [...prev.hidden, key]
      };
    });
  };

  const resetColumnLayout = () => {
    setColumnPrefs(getDefaultColumnPrefs());
  };

  const moveColumn = (fromKey, toKey) => {
    if (!fromKey || fromKey === toKey) return;

    setColumnPrefs(prev => {
      const order = [...prev.order];
      const fromIndex = order.indexOf(fromKey);
      const toIndex = order.indexOf(toKey);
      if (fromIndex === -1 || toIndex === -1) return prev;

      order.splice(fromIndex, 1);
      order.splice(toIndex, 0, fromKey);
      return { ...prev, order };
    });
  };

  const startColumnResize = (event, key) => {
    event.preventDefault();
    event.stopPropagation();

    resizeRef.current = {
      key,
      startX: event.clientX,
      startWidth: columnPrefs.widths[key] || DEFAULT_COLUMNS.find(column => column.key === key)?.width || 140
    };

    const handleMouseMove = (moveEvent) => {
      const activeResize = resizeRef.current;
      if (!activeResize) return;
      const nextWidth = Math.max(80, activeResize.startWidth + moveEvent.clientX - activeResize.startX);

      setColumnPrefs(prev => ({
        ...prev,
        widths: { ...prev.widths, [activeResize.key]: nextWidth }
      }));
    };

    const handleMouseUp = () => {
      resizeRef.current = null;
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  useEffect(() => () => {
    resizeRef.current = null;
  }, []);

  const handleCellClick = (customer, field) => {
    if (customer._saving) return;
    if (field === 'followupStatus' || field === 'callStatus') return;
    const canEdit = canUserEditField(field, userRole);
    if (!canEdit) return;
    setEditingCell({ id: customer._id, field });
    setEditValue(customer[field] || '');
  };

  const handleSave = async (customer, forcedValue = null, completionProof = null) => {
    if (editingCell) {
      const value = forcedValue !== null ? forcedValue : editValue;

      if (editingCell.field === 'followupStatus' && value === 'Completed' && forcedValue === null) {
        loadDocuments(customer).then((full) => {
          if (!full || !requireCustomerDetails(full)) return;
          setCompletionProofData({
            customer: full,
            passportPhoto: full.passportPhoto || '',
            nationalIdFrontImage: full.nationalIdFrontImage || '',
            nationalIdBackImage: full.nationalIdBackImage || '',
            paymentScreenshot: full.paymentScreenshot || '',
            paymentOption: full.paymentOption || 'Full Payment',
            paymentBank: full.paymentBank || 'Commercial Bank of Ethiopia (CBE)',
            fsNumber: full.fsNumber || ''
          });
          setIsCompletionProofOpen(true);
        });
        return false;
      }

      const updated = {
        ...customer,
        [editingCell.field]: value,
        ...(completionProof || {})
      };

      // If course selection changed, sync courseId/price
      if (editingCell.field === 'contactTitle') {
        const courseDetails = getCourseDetails(editValue);
        if (courseDetails) {
          updated.courseId = courseDetails.id;
          updated.coursePrice = courseDetails.price;
          // If already completed, refresh commission using current price
          if (updated.followupStatus === 'Completed') {
            updated.commission = calculateCommission(courseDetails.name, courseDetails.price);
          }
        }
      }

      // If we're updating the followupStatus to "Completed", calculate commission
      if (editingCell.field === 'followupStatus' && value === 'Completed') {
        const courseDetails = getCourseDetails(customer.contactTitle, customer.courseId);
        if (courseDetails) {
          const commission = calculateCommission(courseDetails.name, courseDetails.price);
          updated.commission = commission;
          updated.coursePrice = courseDetails.price;
          updated.courseId = courseDetails.id;
        }
      }

      const saved = await onUpdate(customer._id || customer.id, updated);
      if (!saved) return false;
      // Track updated customer
      setUpdatedCustomers(prev => new Set(prev).add(customer._id));
      // Clear the indicator after 2 seconds
      setTimeout(() => {
        setUpdatedCustomers(prev => {
          const newSet = new Set(prev);
          newSet.delete(customer._id);
          return newSet;
        });
      }, 2000);
      setEditingCell(null);
      setEditValue('');
      return true;
    }
    return false;
  };

  const handleCancel = () => {
    setEditingCell(null);
    setEditValue('');
  };

  const cancelCompletionProof = () => {
    const reopenEditModal = Boolean(completionProofData?.isEditModal);
    if (reopenEditModal) {
      setEditModalCustomer(prev => prev ? {
        ...prev,
        followupStatus: completionProofData.previousStatus || 'Pending'
      } : prev);
    }
    setIsCompletionProofOpen(false);
    setCompletionProofData(null);
    setEditingCell(null);
    setEditValue('');
    if (reopenEditModal) setIsEditModalOpen(true);
  };

  const handleConfirmCompletionProof = async () => {
    if (!completionProofData) return;
    const {
      customer,
      passportPhoto,
      nationalIdFrontImage,
      nationalIdBackImage,
      paymentScreenshot,
      paymentOption,
      paymentBank,
      fsNumber
    } = completionProofData;

    const resolvedBank = (paymentBank && paymentBank.trim()) || customer?.paymentBank || 'Commercial Bank of Ethiopia (CBE)';

    // The day the customer bought; today unless the agent changed it.
    const saleDate = completionProofData.saleDate || todayInEthiopia();
    if (saleDateProblem(saleDate)) return;

    if (!paymentScreenshot) {
      toast({
        title: 'Payment Screenshot Required',
        description: 'Please upload payment bank slip / screenshot before marking as Completed.',
        status: 'warning',
        duration: 3500,
        isClosable: true
      });
      return;
    }

    const proof = {
      passportPhoto: passportPhoto || '',
      nationalIdFrontImage: nationalIdFrontImage || '',
      nationalIdBackImage: nationalIdBackImage || '',
      paymentScreenshot: paymentScreenshot || '',
      paymentOption: paymentOption || 'Full Payment',
      paymentBank: resolvedBank,
      fsNumber: fsNumber || '',
      saleDate
    };

    if (completionProofData.isNew) {
      let customerToAdd = {
        ...completionProofData.customer,
        followupStatus: 'Completed',
        ...proof
      };
      if (customerToAdd.contactTitle) {
        const courseDetails = getCourseDetails(customerToAdd.contactTitle);
        if (courseDetails) {
          customerToAdd.coursePrice = courseDetails.price;
          customerToAdd.courseId = courseDetails.id;
          customerToAdd.commission = calculateCommission(courseDetails.name, courseDetails.price);
        }
      }
      setIsCompletingSale(true);
      try {
        const saved = await onAdd(customerToAdd);
        if (!saved) return;
        closeNewCustomerRow();
        setIsCompletionProofOpen(false);
        setCompletionProofData(null);
      } finally {
        setIsCompletingSale(false);
      }
      return;
    }

    const targetId = customer?._id || customer?.id;
    if (!targetId) {
      toast({
        title: 'Error',
        description: 'Customer ID not found.',
        status: 'error',
        duration: 3500,
        isClosable: true
      });
      return;
    }

    const payload = { ...customer, followupStatus: 'Completed', ...proof };
    const courseDetails = getCourseDetails(payload.contactTitle, payload.courseId);
    if (courseDetails) {
      payload.coursePrice = courseDetails.price;
      payload.courseId = courseDetails.id;
      payload.commission = calculateCommission(courseDetails.name, courseDetails.price);
    }

    setIsCompletingSale(true);
    try {
      const saved = await onUpdate(targetId, payload);
      if (saved === null || saved === false) return;

      setUpdatedCustomers(prev => new Set(prev).add(targetId));
      setTimeout(() => {
        setUpdatedCustomers(prev => {
          const next = new Set(prev);
          next.delete(targetId);
          return next;
        });
      }, 2000);

      toast({
        title: 'Sale Completed',
        description: `${customer.customerName || 'Customer'} marked as Completed with payment slip attached.`,
        status: 'success',
        duration: 4000,
        isClosable: true
      });

      setEditModalCustomer(null);
      setIsCompletionProofOpen(false);
      setCompletionProofData(null);
      setEditingCell(null);
      setEditValue('');
    } catch (err) {
      console.error('Failed to complete sale:', err);
      toast({
        title: 'Completion Failed',
        description: err.response?.data?.message || err.message || 'Could not complete sale.',
        status: 'error',
        duration: 4000,
        isClosable: true
      });
    } finally {
      setIsCompletingSale(false);
    }
  };

  const handleInputChange = (e) => setEditValue(e.target.value);

  // A sale can't be completed until every required detail is filled in.
  const requireCustomerDetails = (customer) => {
    const missingFields = getMissingSalesFields({ ...customer, contactTitle: customer.contactTitle || customer.courseName, ...splitPersonName(customer, customer.customerName) });
    if (!missingFields.length) return true;
    toast({ title: 'Required information missing', description: `Please provide: ${missingFields.join(', ')}.`, status: 'warning', duration: 5000, isClosable: true });
    setEditingCell(null);
    setEditValue('');
    handleOpenEditModal(customer);
    return false;
  };

  const handleStatusChange = async (customer, newStatus) => {
    if (!customer) return;
    const currentStatus = customer.followupStatus || 'Pending';
    if (currentStatus === newStatus) return;

    if (newStatus === 'Completed') {
      const full = await loadDocuments(customer);
      if (!full || !requireCustomerDetails(full)) return;
      setCompletionProofData({
        isEditModal: false,
        customer: full,
        previousStatus: currentStatus,
        passportPhoto: full.passportPhoto || '',
        nationalIdFrontImage: full.nationalIdFrontImage || '',
        nationalIdBackImage: full.nationalIdBackImage || '',
        paymentScreenshot: full.paymentScreenshot || '',
        paymentOption: full.paymentOption || 'Full Payment',
        paymentBank: full.paymentBank || 'Commercial Bank of Ethiopia (CBE)',
        fsNumber: full.fsNumber || ''
      });
      setIsCompletionProofOpen(true);
      return;
    }

    const targetId = customer._id || customer.id;
    if (!targetId) return;

    const payload = {
      ...customer,
      followupStatus: newStatus
    };

    if (payload.contactTitle) {
      const courseDetails = getCourseDetails(payload.contactTitle, payload.courseId);
      if (courseDetails) {
        payload.courseId = courseDetails.id;
        payload.coursePrice = courseDetails.price;
      }
    }

    try {
      await onUpdate(targetId, payload);
      setUpdatedCustomers(prev => new Set(prev).add(targetId));
      setTimeout(() => {
        setUpdatedCustomers(prev => {
          const next = new Set(prev);
          next.delete(targetId);
          return next;
        });
      }, 2000);
      toast({
        title: 'Status Updated',
        description: `${customer.customerName || 'Customer'} marked as ${newStatus}`,
        status: 'success',
        duration: 3000,
        isClosable: true
      });
    } catch (err) {
      console.error('Failed to update status:', err);
      toast({
        title: 'Update Failed',
        description: err.response?.data?.message || err.message || 'Could not update status.',
        status: 'error',
        duration: 4000,
        isClosable: true
      });
    }
  };

  const handleCallStatusChange = async (customer, newStatus) => {
    if (!customer) return;
    const currentStatus = customer.callStatus || 'Not Called';
    if (currentStatus === newStatus) return;

    const targetId = customer._id || customer.id;
    if (!targetId) return;

    try {
      await onUpdate(targetId, { ...customer, callStatus: newStatus });
      setUpdatedCustomers(prev => new Set(prev).add(targetId));
      setTimeout(() => {
        setUpdatedCustomers(prev => {
          const next = new Set(prev);
          next.delete(targetId);
          return next;
        });
      }, 2000);
      toast({
        title: 'Call Status Updated',
        description: `${customer.customerName || 'Customer'} call marked as ${newStatus}`,
        status: 'success',
        duration: 2500,
        isClosable: true
      });
    } catch (err) {
      console.error('Failed to update call status:', err);
      toast({
        title: 'Update Failed',
        description: err.response?.data?.message || err.message || 'Could not update call status.',
        status: 'error',
        duration: 4000,
        isClosable: true
      });
    }
  };

  const handleNewCustomerChange = (e) => {
    const { name, value } = e.target;
    setNewCustomerData(prev => {
      const next = applyCustomerChange(prev, name, value);
      if (name === 'contactTitle') {
        const courseDetails = getCourseDetails(value);
        if (courseDetails) {
          next.courseId = courseDetails.id;
          next.coursePrice = courseDetails.price;
        }
      }
      return next;
    });
  };

  const closeNewCustomerRow = () => {
    setNewCustomerData(createEmptyCustomer());
    setAddingRow(false);
  };

  const openNewCustomerRow = () => {
    window.dispatchEvent(new Event('sales:new-followup'));
    setNewCustomerData(createEmptyCustomer());
    setAddingRow(true);
    setTimeout(() => {
      nameInputRef.current?.focus();
    }, 100);
  };

  const handleKeyDown = (e, customer) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSave(customer);
    } else if (e.key === 'Escape') {
      handleCancel();
    }
  };

  const handleNewCustomerKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddNewCustomer();
    } else if (e.key === 'Escape') {
      closeNewCustomerRow();
    }
  };

  const handleAddNewCustomer = async () => {
    const missingFields = getMissingSalesFields(newCustomerData);
    if (missingFields.length) {
      toast({ title: 'Required information missing', description: `Please provide: ${missingFields.join(', ')}.`, status: 'warning', duration: 3500, isClosable: true });
      if (!newCustomerData.firstName.trim()) nameInputRef.current?.focus();
      return;
    }

    if (newCustomerData.followupStatus === 'Completed') {
      setCompletionProofData({
        isNew: true,
        customer: { ...newCustomerData },
        passportPhoto: newCustomerData.passportPhoto || '',
        nationalIdFrontImage: newCustomerData.nationalIdFrontImage || '',
        nationalIdBackImage: newCustomerData.nationalIdBackImage || '',
        paymentScreenshot: newCustomerData.paymentScreenshot || '',
        paymentOption: newCustomerData.paymentOption || 'Full Payment',
        paymentBank: newCustomerData.paymentBank || 'Commercial Bank of Ethiopia (CBE)',
        fsNumber: newCustomerData.fsNumber || ''
      });
      setIsCompletionProofOpen(true);
      return;
    }

    const newCustomer = newCustomerData;
    // If the new customer has a "Completed" status, calculate commission
    let customerToAdd = { ...newCustomer };

    if (newCustomer.contactTitle) {
      const courseDetails = getCourseDetails(newCustomer.contactTitle);
      if (courseDetails) {
        customerToAdd.coursePrice = courseDetails.price;
        customerToAdd.courseId = courseDetails.id;
        if (newCustomer.followupStatus === 'Completed') {
          const commission = calculateCommission(courseDetails.name, courseDetails.price);
          customerToAdd.commission = commission;
        }
      }
    }
    
    const saved = await onAdd(customerToAdd);
    if (!saved) return;
    closeNewCustomerRow();
  };

  const renderEditableCell = (customer, field, value, type = 'text') => {
    // Check if user can edit this field
    const canEdit = canUserEditField(field, userRole);
    if (!canEdit) {
      // If user cannot edit, just display the value
      return (
        <Td key={field}>
          {value}
        </Td>
      );
    }

    const handleBlur = () => {
      handleSave(customer);
    };

    if (type === 'select') {
      return (
        <Td key={field} p={1}>
          {field === 'contactTitle' ? (
            <Select
              value={getCourseDetails(editValue)?.name || editValue}
              onChange={handleInputChange}
              onBlur={handleBlur}
              autoFocus
              {...compactSelectProps}
            >
              <option value="">{isEnisra ? 'Select Package / Course' : 'Select Course'}</option>
              {(Array.isArray(courses) ? courses : []).map(course => (
                <option key={course._id} value={course.name}>
                  {course.name}
                </option>
              ))}
            </Select>
          ) : (
            <Select
              value={editValue}
              onChange={handleInputChange}
              onBlur={handleBlur}
              autoFocus
              {...compactSelectProps}
            >
              {field === 'callStatus' ? (
                <>
                  <option value="Called">Called</option>
                  <option value="Not Called">Not Called</option>
                  <option value="Busy">Busy</option>
                  <option value="No Answer">No Answer</option>
                  <option value="Callback">Callback</option>
                  <option value="2x Called">2x Called</option>
                </>
              ) : field === 'schedulePreference' ? (
                <>
                  <option value="Regular">Regular</option>
                  <option value="Weekend">Weekend</option>
                  <option value="Night">Night</option>
                  <option value="Online">Online</option>
                </>
              ) : field === 'gender' ? (
                <>
                  <option value="" disabled>Select</option>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                </>
              ) : field === 'packageScope' ? (
                <>
                  <option value="Local">Local</option>
                  <option value="International">International</option>
                </>
              ) : (
                <>
                  <option value="Prospect">Prospect</option>
                  <option value="Pending">Pending</option>
                  <option value="Completed">Completed</option>
                  <option value="Scheduled">Scheduled</option>
                  <option value="Cancelled">Cancelled</option>
                  {/* <option value="Imported">Imported</option> */}
                </>
              )}
            </Select>
          )}
        </Td>
      );
    }
    
    if (type === 'textarea') {
      return (
        <Td key={field} p={1}>
          <Textarea
            value={editValue}
            onChange={handleInputChange}
            onKeyDown={(e) => handleKeyDown(e, customer)}
            size="xs"
            rows={2}
            autoFocus
            onBlur={handleBlur}
            fontSize="sm"
            p={1}
          />
        </Td>
      );
    }
    
    return (
      <Td key={field} p={1}>
        <Input
          type={type}
          value={editValue}
          onChange={handleInputChange}
          onKeyDown={(e) => handleKeyDown(e, customer)}
          size="xs"
          autoFocus
          onBlur={handleBlur}
          fontSize="sm"
          p={1}
        />
      </Td>
    );
  };



  const getStatusBadgeVariant = (status, type) => {
    if (type === 'call') {
      switch (status) {
        case 'Called': return 'green';
        case 'Not Called': return 'gray';
        case 'Busy': return 'red';
        case 'No Answer': return 'orange';
        case 'Callback': return 'purple';
        case '2x Called': return 'teal';
        default: return 'gray';
      }
    } else {
      switch (status) {
        case 'Prospect': return 'blue';
        case 'Completed': return 'green';
        case 'Pending': return 'yellow';
        case 'Scheduled': return 'purple';
        case 'Cancelled': return 'red';
        case 'Imported': return 'cyan';
        default: return 'gray';
      }
    }
  };

  const getScopeBadgeVariant = (scope) => {
    switch (scope) {
      case 'Local':
        return 'green';
      case 'International':
        return 'purple';
      default:
        return 'gray';
    }
  };

  const getCellBaseProps = (key) => ({
    py: 2,
    px: 2,
    fontSize: 'xs',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  });



  const renderDisplayCell = (customer, field, children, extraProps = {}) => (
    <Td
      key={field}
      onClick={() => handleCellClick(customer, field)}
      _hover={{ cursor: 'pointer', bg: 'teal.50' }}
      {...getCellBaseProps(field)}
      {...extraProps}
    >
      {children}
    </Td>
  );

  const renderNewCustomerColumnCell = (column) => {
    const { key } = column;
    const baseCellProps = {
      p: 1.5,
      verticalAlign: 'middle',
    };

    switch (key) {
      case 'customerName':
        return (
          <Td key={key} {...baseCellProps}>
            <VStack spacing={1} align="stretch">
              {[
                ['firstName', 'First name *'],
                ['lastName', 'Last name *'],
                ['grandfatherName', 'Grandfather name *'],
              ].map(([field, placeholder]) => (
                <Input
                  key={field}
                  ref={field === 'firstName' ? nameInputRef : undefined}
                  name={field}
                  aria-label={placeholder.replace(' *', '')}
                  value={newCustomerData[field] || ''}
                  onChange={handleNewCustomerChange}
                  onKeyDown={handleNewCustomerKeyDown}
                  placeholder={placeholder}
                  size="xs"
                  borderRadius="md"
                  focusBorderColor="teal.500"
                  bg="white"
                  _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
                />
              ))}
            </VStack>
          </Td>
        );
      case 'gender':
        return (
          <Td key={key} {...baseCellProps}>
            <Select
              name="gender"
              aria-label="Gender"
              value={newCustomerData.gender || ''}
              onChange={handleNewCustomerChange}
              onKeyDown={handleNewCustomerKeyDown}
              size="xs"
              borderRadius="md"
              focusBorderColor="teal.500"
              bg="white"
              _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
            >
              <option value="">Gender *</option>
              <option value="Female">Female</option>
              <option value="Male">Male</option>
            </Select>
          </Td>
        );
      case 'contactTitle':
        return (
          <Td key={key} {...baseCellProps}>
            <Select
              name="contactTitle"
              value={getCourseDetails(newCustomerData.contactTitle)?.name || newCustomerData.contactTitle || ''}
              onChange={handleNewCustomerChange}
              onKeyDown={handleNewCustomerKeyDown}
              size="xs"
              borderRadius="md"
              focusBorderColor="teal.500"
              bg="white"
              _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
            >
              <option value="">{isEnisra ? 'Package / Course *' : 'Select Course *'}</option>
              {(Array.isArray(courses) ? courses : []).map(course => (
                <option key={course._id} value={course.name}>
                  {course.name}
                </option>
              ))}
            </Select>
          </Td>
        );
      case 'phone':
        return (
          <Td key={key} {...baseCellProps}>
            <Input
              name="phone"
              value={newCustomerData.phone || ''}
              onChange={handleNewCustomerChange}
              onKeyDown={handleNewCustomerKeyDown}
              placeholder="Phone *"
              size="xs"
              borderRadius="md"
              focusBorderColor="teal.500"
              bg="white"
              _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
            />
          </Td>
        );
      case 'callStatus':
        return (
          <Td key={key} {...baseCellProps}>
            <Select
              name="callStatus"
              value={newCustomerData.callStatus || 'Not Called'}
              onChange={handleNewCustomerChange}
              onKeyDown={handleNewCustomerKeyDown}
              size="xs"
              borderRadius="md"
              focusBorderColor="teal.500"
              bg="white"
              _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
            >
              {CALL_STATUS_OPTIONS.map(st => (
                <option key={st} value={st}>{st}</option>
              ))}
            </Select>
          </Td>
        );
      case 'followupStatus':
        return (
          <Td key={key} {...baseCellProps}>
            <Select
              name="followupStatus"
              value={newCustomerData.followupStatus || 'Pending'}
              onChange={handleNewCustomerChange}
              onKeyDown={handleNewCustomerKeyDown}
              size="xs"
              borderRadius="md"
              focusBorderColor="teal.500"
              bg="white"
              _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
            >
              {FOLLOWUP_STATUS_OPTIONS.map(st => (
                <option key={st} value={st}>{st}</option>
              ))}
            </Select>
          </Td>
        );
      case 'schedulePreference':
        return (
          <Td key={key} {...baseCellProps}>
            <Select
              name="schedulePreference"
              value={newCustomerData.schedulePreference || 'Regular'}
              onChange={handleNewCustomerChange}
              onKeyDown={handleNewCustomerKeyDown}
              size="xs"
              borderRadius="md"
              focusBorderColor="teal.500"
              bg="white"
              _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
            >
              <option value="Regular">Regular</option>
              <option value="Weekend">Weekend</option>
              <option value="Night">Night</option>
              <option value="Online">Online</option>
            </Select>
          </Td>
        );
      case 'packageScope':
        return (
          <Td key={key} {...baseCellProps}>
            <Select
              name="packageScope"
              value={newCustomerData.packageScope || 'Local'}
              onChange={handleNewCustomerChange}
              onKeyDown={handleNewCustomerKeyDown}
              size="xs"
              borderRadius="md"
              focusBorderColor="teal.500"
              bg="white"
              _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
            >
              <option value="Local">Local</option>
              <option value="International">International</option>
            </Select>
          </Td>
        );
      case 'date':
        return (
          <Td key={key} {...baseCellProps}>
            <Input
              name="date"
              type="date"
              value={newCustomerData.date ? newCustomerData.date.slice(0, 10) : new Date().toISOString().slice(0, 10)}
              onChange={handleNewCustomerChange}
              onKeyDown={handleNewCustomerKeyDown}
              size="xs"
              borderRadius="md"
              focusBorderColor="teal.500"
              bg="white"
              _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
            />
          </Td>
        );
      case 'email':
        return (
          <Td key={key} {...baseCellProps}>
            <Input
              name="email"
              type="email"
              value={newCustomerData.email || ''}
              onChange={handleNewCustomerChange}
              onKeyDown={handleNewCustomerKeyDown}
              placeholder="Email"
              size="xs"
              borderRadius="md"
              focusBorderColor="teal.500"
              bg="white"
              _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
            />
          </Td>
        );
      case 'note':
        return (
          <Td key={key} {...baseCellProps}>
            <Input
              name="note"
              value={newCustomerData.note || ''}
              onChange={handleNewCustomerChange}
              onKeyDown={handleNewCustomerKeyDown}
              placeholder="Notes..."
              size="xs"
              borderRadius="md"
              focusBorderColor="teal.500"
              bg="white"
              _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
            />
          </Td>
        );
      case 'actions':
        return (
          <Td key={key} p={1.5} textAlign="center" verticalAlign="middle">
            <HStack spacing={1} justify="center">
              <IconButton
                icon={<CheckIcon boxSize={2.5} />}
                size="xs"
                colorScheme="teal"
                onClick={handleAddNewCustomer}
                aria-label="Save Customer"
                title="Save Customer"
              />
              <IconButton
                icon={<CloseIcon boxSize={2} />}
                size="xs"
                variant="ghost"
                colorScheme="gray"
                onClick={closeNewCustomerRow}
                aria-label="Cancel"
                title="Cancel"
              />
            </HStack>
          </Td>
        );
      default:
        return <Td key={key} {...baseCellProps} />;
    }
  };

  const renderCustomerColumnCell = (customer, column) => {
    const { key } = column;

    if (editingCell && editingCell.id === customer._id && editingCell.field === key) {
      if (key === 'gender' || key === 'contactTitle' || key === 'schedulePreference' || key === 'packageScope') {
        return renderEditableCell(customer, key, customer[key], 'select');
      }
      if (key === 'note') {
        return renderEditableCell(customer, 'note', customer.note, 'textarea');
      }
      return renderEditableCell(customer, key, customer[key]);
    }

    switch (key) {
      case 'customerName':
        return renderDisplayCell(customer, 'customerName', customer.customerName);
      case 'gender':
        return renderDisplayCell(customer, 'gender', customer.gender);
      case 'contactTitle': {
        const cDetails = getCourseDetails(customer.contactTitle, customer.courseId);
        const hasEtb = customer.contactTitle && customer.contactTitle.includes('ETB');
        const displayLabel = customer.contactTitle
          ? (!hasEtb && cDetails && cDetails.price > 0
              ? `${customer.contactTitle} (ETB ${Number(cDetails.price).toLocaleString()})`
              : (cDetails?.name || customer.contactTitle))
          : (isEnisra ? 'Select package/course' : 'Select course');

        return renderDisplayCell(
          customer,
          'contactTitle',
          <Tooltip
            label={`${customer.contactTitle || 'No course selected'} - ${formatPrice(getCustomerCoursePrice(customer))}`}
            hasArrow
            placement="top"
            openDelay={250}
          >
            <Text as="span">{displayLabel}</Text>
          </Tooltip>
        );
      }
      case 'phone':
        return renderDisplayCell(customer, 'phone', customer.phone);
      case 'callStatus': {
        const canEdit = canUserEditField('callStatus', userRole);
        return (
          <Td
            key="callStatus"
            {...getCellBaseProps('callStatus')}
            p={1}
            onClick={(e) => e.stopPropagation()}
          >
            <Menu isLazy placement="bottom-start" gutter={4}>
              <MenuButton
                as={Box}
                cursor={canEdit ? 'pointer' : 'default'}
                w="fit-content"
                maxW="100%"
                title={canEdit ? 'Click to change call status' : undefined}
                role="button"
                tabIndex={canEdit ? 0 : -1}
                aria-label={`Change call status, current: ${customer.callStatus || 'Not Called'}`}
              >
                <Badge
                  variant="solid"
                  colorScheme={getStatusBadgeVariant(customer.callStatus, 'call')}
                  {...compactBadgeProps}
                  cursor={canEdit ? 'pointer' : 'default'}
                  display="inline-flex"
                  alignItems="center"
                  gap={1}
                  transition="all 0.15s ease"
                  _hover={canEdit ? { transform: 'scale(1.05)', filter: 'brightness(1.08)', boxShadow: 'sm' } : undefined}
                  _active={canEdit ? { transform: 'scale(0.96)' } : undefined}
                >
                  <Text as="span">{customer.callStatus || 'Not Called'}</Text>
                  {canEdit && <Icon as={FiChevronDown} boxSize="10px" opacity={0.85} />}
                </Badge>
              </MenuButton>
              {canEdit && (
                <Portal>
                  <MenuList
                    zIndex="1600"
                    minW="140px"
                    py={1}
                    px={1}
                    boxShadow="lg"
                    borderRadius="md"
                    borderColor="gray.200"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {CALL_STATUS_OPTIONS.map((status) => {
                      const isCurrent = (customer.callStatus || 'Not Called').toLowerCase() === status.toLowerCase();
                      return (
                        <MenuItem
                          key={status}
                          onClick={() => handleCallStatusChange(customer, status)}
                          bg={isCurrent ? 'teal.50' : 'transparent'}
                          _hover={{ bg: 'teal.100' }}
                          borderRadius="sm"
                          py={1.5}
                          px={2}
                        >
                          <Flex align="center" justify="space-between" w="100%">
                            <Badge
                              variant="solid"
                              colorScheme={getStatusBadgeVariant(status, 'call')}
                              fontSize="10px"
                              px={1.5}
                              py={0.5}
                              borderRadius="full"
                            >
                              {status}
                            </Badge>
                            {isCurrent && <Icon as={FiCheck} color="teal.600" boxSize={3.5} ml={2} />}
                          </Flex>
                        </MenuItem>
                      );
                    })}
                  </MenuList>
                </Portal>
              )}
            </Menu>
          </Td>
        );
      }
      case 'followupStatus': {
        const canEdit = canUserEditField('followupStatus', userRole);
        return (
          <Td
            key="followupStatus"
            {...getCellBaseProps('followupStatus')}
            p={1}
            onClick={(e) => e.stopPropagation()}
          >
            <Menu isLazy placement="bottom-start" gutter={4}>
              <MenuButton
                as={Box}
                cursor={canEdit ? 'pointer' : 'default'}
                w="fit-content"
                maxW="100%"
                title={canEdit ? 'Click to change status' : undefined}
                role="button"
                tabIndex={canEdit ? 0 : -1}
                aria-label={`Change follow-up status, current: ${customer.followupStatus || 'Pending'}`}
              >
                <Badge
                  variant="solid"
                  colorScheme={getStatusBadgeVariant(customer.followupStatus, 'followup')}
                  {...compactBadgeProps}
                  cursor={canEdit ? 'pointer' : 'default'}
                  display="inline-flex"
                  alignItems="center"
                  gap={1}
                  transition="all 0.15s ease"
                  _hover={canEdit ? { transform: 'scale(1.05)', filter: 'brightness(1.08)', boxShadow: 'sm' } : undefined}
                  _active={canEdit ? { transform: 'scale(0.96)' } : undefined}
                >
                  <Text as="span">{customer.followupStatus || 'Pending'}</Text>
                  {canEdit && <Icon as={FiChevronDown} boxSize="10px" opacity={0.85} />}
                </Badge>
              </MenuButton>
              {canEdit && (
                <Portal>
                  <MenuList
                    zIndex="1600"
                    minW="140px"
                    py={1}
                    px={1}
                    boxShadow="lg"
                    borderRadius="md"
                    borderColor="gray.200"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {FOLLOWUP_STATUS_OPTIONS.map((status) => {
                      const isCurrent = (customer.followupStatus || 'Pending').toLowerCase() === status.toLowerCase();
                      return (
                        <MenuItem
                          key={status}
                          onClick={() => handleStatusChange(customer, status)}
                          bg={isCurrent ? 'teal.50' : 'transparent'}
                          _hover={{ bg: 'teal.100' }}
                          borderRadius="sm"
                          py={1.5}
                          px={2}
                        >
                          <Flex align="center" justify="space-between" w="100%">
                            <Badge
                              variant="solid"
                              colorScheme={getStatusBadgeVariant(status, 'followup')}
                              fontSize="10px"
                              px={1.5}
                              py={0.5}
                              borderRadius="full"
                            >
                              {status}
                            </Badge>
                            {isCurrent && <Icon as={FiCheck} color="teal.600" boxSize={3.5} ml={2} />}
                          </Flex>
                        </MenuItem>
                      );
                    })}
                  </MenuList>
                </Portal>
              )}
            </Menu>
          </Td>
        );
      }
      case 'schedulePreference':
        return renderDisplayCell(customer, 'schedulePreference', customer.schedulePreference || 'Regular');
      case 'packageScope':
        return renderDisplayCell(
          customer,
          'packageScope',
          <Badge variant="subtle" colorScheme={getScopeBadgeVariant(customer.packageScope || 'Local')} {...compactBadgeProps}>
            {customer.packageScope || 'Local'}
          </Badge>
        );
      case 'date':
        return <Td key="date" {...getCellBaseProps('date')}>{customer.date ? formatDate(customer.date) : 'N/A'}</Td>;
      case 'email':
        return renderDisplayCell(customer, 'email', customer.email);
      case 'note':
        return renderDisplayCell(customer, 'note', customer.note);
      case 'actions':
        if (customer._saving) {
          return (
            <Td key="actions" p={1.5}>
              <Badge colorScheme="teal" variant="subtle" fontSize="2xs">Saving…</Badge>
            </Td>
          );
        }
        return (
          <Td key="actions" p={1} position="relative">
            {updatedCustomers.has(customer._id) && (
              <Box
                position="absolute"
                top="2px"
                left="2px"
                w="6px"
                h="6px"
                bg="green.500"
                borderRadius="50%"
                zIndex="1"
              />
            )}
            <HStack spacing={0.5} justify="center">
              <Tooltip label="Edit customer" hasArrow>
                <IconButton
                  icon={<EditIcon />}
                  colorScheme="teal"
                  size="xs"
                  variant="ghost"
                  onClick={() => handleOpenEditModal(customer)}
                  aria-label="Edit customer"
                />
              </Tooltip>
              <Tooltip label="Delete customer" hasArrow>
                <IconButton
                  icon={<DeleteIcon />}
                  colorScheme="red"
                  size="xs"
                  variant="ghost"
                  onClick={() => handleDeleteClick(customer)}
                  aria-label="Delete customer"
                />
              </Tooltip>
              <Tooltip label="View details" hasArrow>
                <IconButton
                  icon={<InfoIcon />}
                  colorScheme="blue"
                  size="xs"
                  variant="ghost"
                  onClick={async () => {
                    const full = await loadDocuments(customer);
                    if (!full) return;
                    setDrawerCustomer(full);
                    onOpen();
                  }}
                  aria-label="View details"
                />
              </Tooltip>
            </HStack>
          </Td>
        );
      default:
        return null;
    }
  };

  const renderGridValue = (customer, column) => {
    switch (column.key) {
      case 'customerName':
        return customer.customerName || 'N/A';
      case 'gender':
        return customer.gender || 'N/A';
      case 'contactTitle': {
        const cDetails = getCourseDetails(customer.contactTitle, customer.courseId);
        const hasEtb = customer.contactTitle && customer.contactTitle.includes('ETB');
        const displayLabel = customer.contactTitle
          ? (!hasEtb && cDetails && cDetails.price > 0
              ? `${customer.contactTitle} (ETB ${Number(cDetails.price).toLocaleString()})`
              : (cDetails?.name || customer.contactTitle))
          : (isEnisra ? 'Select package/course' : 'Select course');

        return (
          <Tooltip
            label={`${customer.contactTitle || 'No course selected'} - ${formatPrice(getCustomerCoursePrice(customer))}`}
            hasArrow
            placement="top"
            openDelay={250}
          >
            <Text as="span" noOfLines={1}>{displayLabel}</Text>
          </Tooltip>
        );
      }
      case 'phone':
        return customer.phone || 'N/A';
      case 'callStatus': {
        const canEdit = canUserEditField('callStatus', userRole);
        return (
          <Menu isLazy placement="bottom-start" gutter={4}>
            <MenuButton
              as={Box}
              cursor={canEdit ? 'pointer' : 'default'}
              w="fit-content"
              onClick={(e) => e.stopPropagation()}
            >
              <Badge
                variant="solid"
                colorScheme={getStatusBadgeVariant(customer.callStatus, 'call')}
                {...compactBadgeProps}
                cursor={canEdit ? 'pointer' : 'default'}
                display="inline-flex"
                alignItems="center"
                gap={1}
                _hover={canEdit ? { transform: 'scale(1.04)', filter: 'brightness(1.08)' } : undefined}
              >
                <span>{customer.callStatus || 'N/A'}</span>
                {canEdit && <Icon as={FiChevronDown} boxSize="10px" opacity={0.85} />}
              </Badge>
            </MenuButton>
            {canEdit && (
              <Portal>
                <MenuList
                  zIndex="1600"
                  minW="140px"
                  py={1}
                  px={1}
                  boxShadow="lg"
                  borderRadius="md"
                  onClick={(e) => e.stopPropagation()}
                >
                  {CALL_STATUS_OPTIONS.map((status) => {
                    const isCurrent = (customer.callStatus || 'Not Called').toLowerCase() === status.toLowerCase();
                    return (
                      <MenuItem
                        key={status}
                        onClick={() => handleCallStatusChange(customer, status)}
                        bg={isCurrent ? 'teal.50' : 'transparent'}
                        _hover={{ bg: 'teal.100' }}
                        borderRadius="sm"
                        py={1.5}
                        px={2}
                      >
                        <Flex align="center" justify="space-between" w="100%">
                          <Badge
                            variant="solid"
                            colorScheme={getStatusBadgeVariant(status, 'call')}
                            fontSize="10px"
                            px={1.5}
                            py={0.5}
                            borderRadius="full"
                          >
                            {status}
                          </Badge>
                          {isCurrent && <Icon as={FiCheck} color="teal.600" boxSize={3.5} ml={2} />}
                        </Flex>
                      </MenuItem>
                    );
                  })}
                </MenuList>
              </Portal>
            )}
          </Menu>
        );
      }
      case 'followupStatus': {
        const canEdit = canUserEditField('followupStatus', userRole);
        return (
          <Menu isLazy placement="bottom-start" gutter={4}>
            <MenuButton
              as={Box}
              cursor={canEdit ? 'pointer' : 'default'}
              w="fit-content"
              onClick={(e) => e.stopPropagation()}
            >
              <Badge
                variant="solid"
                colorScheme={getStatusBadgeVariant(customer.followupStatus, 'followup')}
                {...compactBadgeProps}
                cursor={canEdit ? 'pointer' : 'default'}
                display="inline-flex"
                alignItems="center"
                gap={1}
                _hover={canEdit ? { transform: 'scale(1.04)', filter: 'brightness(1.08)' } : undefined}
              >
                <span>{customer.followupStatus || 'N/A'}</span>
                {canEdit && <Icon as={FiChevronDown} boxSize="10px" opacity={0.85} />}
              </Badge>
            </MenuButton>
            {canEdit && (
              <Portal>
                <MenuList
                  zIndex="1600"
                  minW="140px"
                  py={1}
                  px={1}
                  boxShadow="lg"
                  borderRadius="md"
                  onClick={(e) => e.stopPropagation()}
                >
                  {FOLLOWUP_STATUS_OPTIONS.map((status) => {
                    const isCurrent = (customer.followupStatus || 'Pending').toLowerCase() === status.toLowerCase();
                    return (
                      <MenuItem
                        key={status}
                        onClick={() => handleStatusChange(customer, status)}
                        bg={isCurrent ? 'teal.50' : 'transparent'}
                        _hover={{ bg: 'teal.100' }}
                        borderRadius="sm"
                        py={1.5}
                        px={2}
                      >
                        <Flex align="center" justify="space-between" w="100%">
                          <Badge
                            variant="solid"
                            colorScheme={getStatusBadgeVariant(status, 'followup')}
                            fontSize="10px"
                            px={1.5}
                            py={0.5}
                            borderRadius="full"
                          >
                            {status}
                          </Badge>
                          {isCurrent && <Icon as={FiCheck} color="teal.600" boxSize={3.5} ml={2} />}
                        </Flex>
                      </MenuItem>
                    );
                  })}
                </MenuList>
              </Portal>
            )}
          </Menu>
        );
      }
      case 'schedulePreference':
        return customer.schedulePreference || 'Regular';
      case 'packageScope':
        return (
          <Badge variant="subtle" colorScheme={getScopeBadgeVariant(customer.packageScope || 'Local')} {...compactBadgeProps}>
            {customer.packageScope || 'Local'}
          </Badge>
        );
      case 'date':
        return customer.date ? formatDate(customer.date) : 'N/A';
      case 'email':
        return customer.email || 'N/A';
      case 'note':
        return customer.note || 'N/A';
      default:
        return null;
    }
  };

  const renderGridCard = (customer) => {
    const fields = visibleColumns.filter(column => column.key !== 'actions');

    return (
      <Box
        key={customer._id}
        borderWidth="1px"
        borderColor="gray.200"
        borderRadius="md"
        bg="white"
        _dark={{ bg: 'gray.800', borderColor: 'gray.700' }}
        p={3}
        boxShadow="xs"
        transition="border-color 0.16s ease, box-shadow 0.16s ease, transform 0.16s ease"
        _hover={{ borderColor: 'teal.300', boxShadow: 'sm', transform: 'translateY(-1px)' }}
        position="relative"
      >
        {updatedCustomers.has(customer._id) && (
          <Box position="absolute" top={2} right={2} w="8px" h="8px" bg="green.500" borderRadius="50%" />
        )}
        <Flex align="flex-start" gap={2} mb={2}>
          <Box minW={0} flex="1">
            <Text fontWeight="semibold" fontSize="sm" color={headerColor} noOfLines={1}>
              {customer.customerName || 'Unnamed customer'}
            </Text>
            <Text fontSize="xs" color="gray.500" noOfLines={1}>
              {customer.phone || customer.email || 'No contact info'}
            </Text>
          </Box>
          <HStack spacing={1}>
            <Tooltip label="Edit customer" hasArrow>
              <IconButton
                icon={<EditIcon />}
                colorScheme="teal"
                size="xs"
                onClick={() => handleOpenEditModal(customer)}
                aria-label="Edit customer"
                variant="outline"
              />
            </Tooltip>
            <Tooltip label="Delete customer" hasArrow>
              <IconButton
                icon={<DeleteIcon />}
                colorScheme="red"
                size="xs"
                onClick={() => handleDeleteClick(customer)}
                aria-label="Delete customer"
                variant="outline"
              />
            </Tooltip>
            <Tooltip label="View details" hasArrow>
              <IconButton
                icon={<InfoIcon />}
                colorScheme="blue"
                size="xs"
                onClick={async () => {
                  const full = await loadDocuments(customer);
                  if (!full) return;
                  setDrawerCustomer(full);
                  onOpen();
                }}
                aria-label="View details"
                variant="outline"
              />
            </Tooltip>
          </HStack>
        </Flex>

        <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={2}>
          {fields.map(column => (
            <Box
              key={column.key}
              minW={0}
              p={2}
              borderRadius="md"
              bg="gray.50"
              _dark={{ bg: '#202b3b', borderColor: '#334155' }}
              borderWidth="1px"
              borderColor="transparent"
            >
              <Text fontSize="2xs" color="gray.500" _dark={{ color: 'gray.400' }} textTransform="uppercase" fontWeight="bold" mb={0.5} noOfLines={1}>
                {column.label}
              </Text>
              <Text fontSize="xs" color="gray.800" _dark={{ color: 'gray.100' }} noOfLines={column.key === 'note' ? 2 : 1}>
                {renderGridValue(customer, column)}
              </Text>
            </Box>
          ))}
        </SimpleGrid>
      </Box>
    );
  };

  if ((!customers || customers.length === 0) && !addingRow) {
    return (
      <Box textAlign="center" py={10} px={6}>
        <Text fontSize="xl" fontWeight="bold" mb={2}>No customers found</Text>
        <Text mb={6}>Get started by adding a new customer.</Text>
        <Button leftIcon={<AddIcon />} colorScheme="teal" onClick={openNewCustomerRow}>
          Add New Customer
        </Button>
      </Box>
    );
  }

  // Resolved course/commission values for drawer (display) fall back to catalog price
  const resolvedCourseDetails = drawerCustomer ? getCourseDetails(drawerCustomer.contactTitle, drawerCustomer.courseId) : null;
  const resolvedCoursePrice = drawerCustomer
    ? (drawerCustomer.coursePrice ?? resolvedCourseDetails?.price ?? null)
    : null;
  const resolvedCommission = drawerCustomer
    ? drawerCustomer.commission || (resolvedCoursePrice != null
        ? calculateCommission(drawerCustomer.contactTitle, resolvedCoursePrice)
        : null)
    : null;

  return (
    <Box w="100%">
      <Flex
        mb={3}
        align={{ base: 'stretch', sm: 'center' }}
        justify="space-between"
        gap={2}
        flexWrap="wrap"
        bg="transparent"
        px={0}
        py={1}
      >
        <Button 
          leftIcon={addingRow ? <CloseIcon boxSize={2} /> : <AddIcon boxSize={2.5} />}
          colorScheme={addingRow ? 'gray' : 'teal'} 
          size="sm"
          borderRadius="lg"
          fontWeight="semibold"
          minW={{ base: '100%', sm: 'auto' }}
          onClick={addingRow ? closeNewCustomerRow : openNewCustomerRow}
        >
          {addingRow ? 'Cancel New Row' : 'Add New Customer'}
        </Button>
        <HStack spacing={2} justify={{ base: 'space-between', sm: 'flex-end' }} w={{ base: '100%', sm: 'auto' }}>
          <Menu closeOnSelect={false}>
            <MenuButton as={Button} leftIcon={<SettingsIcon boxSize={2.5} />} size="sm" variant="outline" borderRadius="lg" minW="100px">
              Columns
            </MenuButton>
            <MenuList minW="220px" maxH="340px" overflowY="auto" zIndex="popover" shadow="lg" borderRadius="xl">
              {columns.map(column => (
                <MenuItem key={column.key} as="div" closeOnSelect={false} py={1.5} px={3}>
                  <Checkbox
                    isChecked={!columnPrefs.hidden.includes(column.key)}
                    isDisabled={column.required}
                    onChange={() => toggleColumnVisibility(column.key)}
                    colorScheme="teal"
                    fontSize="xs"
                  >
                    {column.fullLabel || column.label}
                  </Checkbox>
                </MenuItem>
              ))}
              <Divider my={1} />
              <MenuItem onClick={resetColumnLayout} fontWeight="semibold" fontSize="xs" color="teal.600">
                Reset to default layout
              </MenuItem>
            </MenuList>
          </Menu>
        </HStack>
      </Flex>

      <Box
        overflowX="auto"
        borderRadius="14px"
        borderWidth="1px"
        borderColor="gray.200"
        boxShadow="0 8px 24px rgba(15, 23, 42, 0.06)"
        bg="white"
        _dark={{ bg: 'gray.800', borderColor: 'gray.700' }}
      >
      <Table variant="simple" size="sm" w="100%" sx={{ tableLayout: 'fixed' }}>
        <colgroup>
          {visibleColumns.map(column => (
            <col key={column.key} style={{ width: `${column.width}px` }} />
          ))}
        </colgroup>
        <Thead>
          <Tr bg="#edf8f7" _dark={{ bg: 'whiteAlpha.100' }}>
            {visibleColumns.map(column => (
              <Th
                key={column.key}
                color="#475569"
                _dark={{ color: 'gray.300' }}
                fontWeight="700"
                fontSize="11px"
                letterSpacing="0.04em"
                textTransform="uppercase"
                py={2.5}
                px={2}
                position="relative"
                userSelect="none"
                draggable
                opacity={draggedColumn === column.key ? 0.75 : 1}
                cursor={draggedColumn === column.key ? 'grabbing' : 'grab'}
                bg={dragOverColumn === column.key && draggedColumn !== column.key ? '#d9f2ef' : undefined}
                boxShadow={dragOverColumn === column.key && draggedColumn !== column.key ? 'inset 3px 0 0 #0f766e' : 'none'}
                transform={draggedColumn === column.key ? 'translateY(-1px)' : 'translateY(0)'}
                transition="background 0.18s ease, box-shadow 0.18s ease, opacity 0.18s ease, transform 0.18s ease"
                onDragStart={(event) => {
                  setDraggedColumn(column.key);
                  setDragOverColumn(column.key);
                  event.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setDragOverColumn(column.key);
                }}
                onDragEnter={() => setDragOverColumn(column.key)}
                onDrop={() => {
                  moveColumn(draggedColumn, column.key);
                  setDraggedColumn(null);
                  setDragOverColumn(null);
                }}
                onDragLeave={() => {
                  if (dragOverColumn === column.key) {
                    setDragOverColumn(null);
                  }
                }}
                onDragEnd={() => {
                  setDraggedColumn(null);
                  setDragOverColumn(null);
                }}
              >
                <Flex align="center" minW={0} pointerEvents="none">
                  <Text
                    as="span"
                    overflow="hidden"
                    textOverflow="ellipsis"
                    whiteSpace="nowrap"
                    title={column.fullLabel || column.label}
                  >
                    {column.label}
                  </Text>
                </Flex>
                <Box
                  position="absolute"
                  top={0}
                  right={0}
                  w="6px"
                  h="100%"
                  cursor="col-resize"
                  _hover={{ bg: 'whiteAlpha.400' }}
                  onMouseDown={(event) => startColumnResize(event, column.key)}
                />
              </Th>
            ))}
          </Tr>
        </Thead>
        <Tbody>
          {addingRow && (
            <Tr bg="#f0fdfa" _dark={{ bg: 'teal.900' }} borderBottom="2px solid" borderColor="teal.500">
              {visibleColumns.map(column => renderNewCustomerColumnCell(column))}
            </Tr>
          )}

          {paginatedCustomers && paginatedCustomers.map(customer => (
            <Tr 
              key={customer._id} 
              _hover={{ bg: rowHoverBg }}
              transition="background 0.2s"
              fontSize="sm"
              borderBottom="1px"
              borderColor="#edf1f3"
            >
              {visibleColumns.map(column => renderCustomerColumnCell(customer, column))}
            </Tr>
          ))}
        </Tbody>
      </Table>
      </Box>

      {/* Pagination Controls */}
      {totalItems > 0 && (
        <Flex
          direction={{ base: 'column', md: 'row' }}
          justify="space-between"
          align="center"
          p={3}
          mt={3}
          bg={useColorModeValue('white', 'gray.800')}
          borderRadius="lg"
          border="1px solid"
          borderColor={useColorModeValue('gray.200', 'gray.700')}
          shadow="sm"
          gap={3}
        >
          <HStack spacing={3} flexWrap="wrap">
            <Text fontSize="sm" color="gray.600" fontWeight="medium">
              Showing <Text as="span" fontWeight="bold" color="teal.600">{((safeCurrentPage - 1) * pageSize) + 1}</Text> - <Text as="span" fontWeight="bold" color="teal.600">{Math.min(safeCurrentPage * pageSize, totalItems)}</Text> of <Text as="span" fontWeight="bold">{totalItems}</Text> entries
            </Text>
            <HStack spacing={1}>
              <Text fontSize="xs" color="gray.500">Rows per page:</Text>
              <Select
                size="sm"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                w="75px"
                borderRadius="md"
              >
                <option value={10}>10</option>
                <option value={15}>15</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={200}>200</option>
              </Select>
            </HStack>
          </HStack>

          <HStack spacing={1}>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCurrentPage(1)}
              isDisabled={safeCurrentPage === 1}
              title="First Page"
              px={2}
            >
              «
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              isDisabled={safeCurrentPage === 1}
              px={3}
            >
              ‹ Prev
            </Button>

            <HStack spacing={1} px={2}>
              <Text fontSize="sm" fontWeight="semibold">
                Page {safeCurrentPage} of {totalPages}
              </Text>
            </HStack>

            <Button
              size="sm"
              variant="outline"
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              isDisabled={safeCurrentPage >= totalPages}
              px={3}
            >
              Next ›
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCurrentPage(totalPages)}
              isDisabled={safeCurrentPage >= totalPages}
              title="Last Page"
              px={2}
            >
              »
            </Button>
          </HStack>
        </Flex>
      )}

      {/* Delete Confirmation AlertDialog */}
      <AlertDialog
        isOpen={isDeleteAlertOpen}
        leastDestructiveRef={deleteCancelRef}
        onClose={handleCancelDelete}
        isCentered
      >
        <AlertDialogOverlay>
          <AlertDialogContent>
            <AlertDialogHeader fontSize="lg" fontWeight="bold">
              Delete Customer Follow-up
            </AlertDialogHeader>
            <AlertDialogBody>
              Are you sure you want to delete <strong>{customerToDelete?.customerName || 'this customer'}</strong>? This action cannot be undone.
            </AlertDialogBody>
            <AlertDialogFooter>
              <Button ref={deleteCancelRef} onClick={handleCancelDelete}>
                Cancel
              </Button>
              <Button colorScheme="red" onClick={handleConfirmDelete} ml={3}>
                Delete
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>

      {/* Completed Status Verification & Payment Modal */}
      <Modal
        isOpen={isCompletionProofOpen}
        onClose={cancelCompletionProof}
        size="2xl"
        isCentered
      >
        <ModalOverlay />
        <ModalContent borderRadius="xl" overflow="hidden">
          <ModalHeader bg="teal.600" color="white" py={4}>
            <Flex align="center" gap={2}>
              <Icon as={FiCheckCircle} boxSize={5} />
              <Box>
                <Text fontSize="md" fontWeight="bold">Upload Payment Slip to Complete</Text>
                <Text fontSize="xs" fontWeight="normal" color="teal.100">
                  The payment slip is required for this completed follow-up.
                </Text>
              </Box>
            </Flex>
          </ModalHeader>
          <ModalCloseButton color="white" />
          <ModalBody py={5} px={6} maxH="75vh" overflowY="auto">
            {completionProofData && (
              <VStack spacing={5} align="stretch">
                <Box p={3} bg="teal.50" borderRadius="lg" border="1px solid" borderColor="teal.200">
                  <Text fontSize="sm" fontWeight="bold" color="teal.800">
                    Customer: {completionProofData.customer?.customerName || 'N/A'}
                  </Text>
                  <Text fontSize="xs" color="teal.700" mt={0.5}>
                    Training: {completionProofData.customer?.contactTitle || 'General Training'}
                  </Text>
                </Box>

                <FormControl isRequired isInvalid={Boolean(saleDateProblem(completionProofData.saleDate || todayInEthiopia()))}>
                  <FormLabel htmlFor="sale-date" fontSize="xs" fontWeight="bold">
                    Sale date
                  </FormLabel>
                  <Text fontSize="xs" color="gray.500" mb={1}>
                    The day the customer bought. Change it if the sale was made on an earlier day.
                  </Text>
                  <Input
                    id="sale-date"
                    type="date"
                    size="sm"
                    maxW="220px"
                    value={completionProofData.saleDate || todayInEthiopia()}
                    min={earliestSaleDate()}
                    max={todayInEthiopia()}
                    onChange={(e) => setCompletionProofData(prev => ({ ...prev, saleDate: e.target.value }))}
                  />
                  {saleDateProblem(completionProofData.saleDate || todayInEthiopia()) && (
                    <Text fontSize="xs" color="red.500" mt={1}>
                      {saleDateProblem(completionProofData.saleDate || todayInEthiopia())}
                    </Text>
                  )}
                </FormControl>

                {/* Payment Option, Bank & FS Number row */}
                <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4}>
                  <FormControl isRequired>
                    <FormLabel fontSize="xs" fontWeight="bold">
                      Payment Option
                    </FormLabel>
                    <Select
                      value={completionProofData.paymentOption || 'Full Payment'}
                      onChange={(e) => setCompletionProofData(prev => ({ ...prev, paymentOption: e.target.value }))}
                      size="sm"
                      borderRadius="md"
                    >
                      <option value="Full Payment">Full Payment</option>
                      <option value="Installment">Installment</option>
                      <option value="Partial Payment">Partial Payment</option>
                      <option value="Scholarship / Discounted">Scholarship / Discounted</option>
                      <option value="Sponsored">Sponsored</option>
                    </Select>
                  </FormControl>

                  <FormControl isRequired>
                    <FormLabel fontSize="xs" fontWeight="bold">
                      Payment Bank
                    </FormLabel>
                    <Select
                      value={completionProofData.paymentBank || ''}
                      onChange={(e) => setCompletionProofData(prev => ({ ...prev, paymentBank: e.target.value }))}
                      placeholder="Select Ethiopian Bank"
                      size="sm"
                      borderRadius="md"
                    >
                      {completionProofData.paymentBank && !ETHIOPIAN_BANKS.includes(completionProofData.paymentBank) && (
                        <option value={completionProofData.paymentBank}>{completionProofData.paymentBank}</option>
                      )}
                      {ETHIOPIAN_BANKS.map(bank => (
                        <option key={bank} value={bank}>{bank}</option>
                      ))}
                    </Select>
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="bold">
                      FS Number <Text as="span" fontWeight="normal" color="gray.500">(optional)</Text>
                    </FormLabel>
                    <Input
                      placeholder="e.g. FS-12345678"
                      size="sm"
                      borderRadius="md"
                      value={completionProofData.fsNumber || ''}
                      onChange={(e) => setCompletionProofData(prev => ({ ...prev, fsNumber: e.target.value }))}
                    />
                  </FormControl>
                </SimpleGrid>

                {/* 4 Image Upload Cards */}
                <SimpleGrid templateColumns="repeat(auto-fit, minmax(min(100%, 240px), 1fr))" spacing={3}>
                  <ImageUploadCard
                    label="3×4 Passport Photo"
                    subtitle="PNG, JPG or WEBP"
                    buttonLabel="Upload Photo"
                    value={completionProofData.passportPhoto}
                    onChange={(val) => setCompletionProofData(prev => ({ ...prev, passportPhoto: val }))}
                    onRemove={() => setCompletionProofData(prev => ({ ...prev, passportPhoto: '' }))}
                    onPreview={(src, title) => setFullImageModal({
                      isOpen: true,
                      src,
                      title,
                      subtitle: completionProofData.customer?.customerName
                    })}
                  />

                  <ImageUploadCard
                    label="National ID Front (Optional)"
                    subtitle="PNG, JPG or WEBP"
                    buttonLabel="Upload Front"
                    value={completionProofData.nationalIdFrontImage}
                    onChange={(val) => setCompletionProofData(prev => ({ ...prev, nationalIdFrontImage: val }))}
                    onRemove={() => setCompletionProofData(prev => ({ ...prev, nationalIdFrontImage: '' }))}
                    onPreview={(src, title) => setFullImageModal({
                      isOpen: true,
                      src,
                      title,
                      subtitle: completionProofData.customer?.customerName
                    })}
                  />

                  <ImageUploadCard
                    label="National ID Back (Optional)"
                    subtitle="PNG, JPG or WEBP"
                    buttonLabel="Upload Back"
                    value={completionProofData.nationalIdBackImage}
                    onChange={(val) => setCompletionProofData(prev => ({ ...prev, nationalIdBackImage: val }))}
                    onRemove={() => setCompletionProofData(prev => ({ ...prev, nationalIdBackImage: '' }))}
                    onPreview={(src, title) => setFullImageModal({
                      isOpen: true,
                      src,
                      title,
                      subtitle: completionProofData.customer?.customerName
                    })}
                  />

                  <ImageUploadCard
                    label="Payment Receipt Screenshot (Required)"
                    subtitle="Bank slip or screenshot"
                    buttonLabel="Upload Receipt"
                    isRequired
                    value={completionProofData.paymentScreenshot}
                    onChange={(val) => setCompletionProofData(prev => ({ ...prev, paymentScreenshot: val }))}
                    onRemove={() => setCompletionProofData(prev => ({ ...prev, paymentScreenshot: '' }))}
                    onPreview={(src, title) => setFullImageModal({
                      isOpen: true,
                      src,
                      title,
                      subtitle: `${completionProofData.customer?.customerName || 'Customer'} - ${completionProofData.paymentBank || 'Bank'}`
                    })}
                  />
                </SimpleGrid>
              </VStack>
            )}
          </ModalBody>
          <ModalFooter bg="gray.50" borderTopWidth="1px" borderColor="gray.200">
            <Button
              variant="outline"
              mr={3}
              size="sm"
              onClick={cancelCompletionProof}
            >
              Cancel
            </Button>
            <Button
              colorScheme="green"
              size="sm"
              leftIcon={<Icon as={FiCheckCircle} />}
              onClick={handleConfirmCompletionProof}
              isDisabled={Boolean(saleDateProblem(completionProofData?.saleDate || todayInEthiopia()))}
              isLoading={isCompletingSale}
              loadingText="Saving..."
            >
              Confirm & Complete Sale
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      {/* Edit Customer Modal */}
      <Modal isOpen={isEditModalOpen} onClose={handleCloseEditModal} size="2xl" isCentered>
        <ModalOverlay />
        <ModalContent borderRadius="xl" overflow="hidden">
          <ModalHeader bg="teal.500" color="white">
            Edit Customer Follow-up
          </ModalHeader>
          <ModalCloseButton color="white" />
          <ModalBody py={4} maxH="75vh" overflowY="auto">
            {editModalCustomer && (
              <VStack spacing={4} align="stretch">
                <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                  <CustomerIdentityFields customer={editModalCustomer} onChange={handleEditModalInputChange} />

                  <FormControl isRequired>
                    <FormLabel fontSize="xs" fontWeight="bold">
                      {isEnisra ? 'Enisra Package / Training Course' : 'Training Title'}
                    </FormLabel>
                    <Select
                      name="contactTitle"
                      size="sm"
                      value={getCourseDetails(editModalCustomer.contactTitle, editModalCustomer.courseId)?.name || editModalCustomer.contactTitle || ''}
                      onChange={handleEditModalInputChange}
                    >
                      <option value="">{isEnisra ? 'Select a package / course' : 'Select a course'}</option>
                      {(Array.isArray(courses) ? courses : []).map(course => (
                        <option key={course._id} value={course.name}>
                          {course.name}
                        </option>
                      ))}
                    </Select>
                  </FormControl>

                  <FormControl isRequired>
                    <FormLabel fontSize="xs" fontWeight="bold">Phone</FormLabel>
                    <Input
                      name="phone"
                      size="sm"
                      value={editModalCustomer.phone || ''}
                      onChange={handleEditModalInputChange}
                      placeholder="Phone Number"
                    />
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="bold">Email</FormLabel>
                    <Input
                      name="email"
                      type="email"
                      size="sm"
                      value={editModalCustomer.email || ''}
                      onChange={handleEditModalInputChange}
                      placeholder="Email Address"
                    />
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="bold">Call Status</FormLabel>
                    <Select
                      name="callStatus"
                      size="sm"
                      value={editModalCustomer.callStatus || 'Not Called'}
                      onChange={handleEditModalInputChange}
                    >
                      <option value="Called">Called</option>
                      <option value="Not Called">Not Called</option>
                      <option value="Busy">Busy</option>
                      <option value="No Answer">No Answer</option>
                      <option value="Callback">Callback</option>
                      <option value="2x Called">2x Called</option>
                    </Select>
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="bold">Follow-up Status</FormLabel>
                    <Select
                      name="followupStatus"
                      size="sm"
                      value={editModalCustomer.followupStatus || 'Pending'}
                      onChange={handleEditModalInputChange}
                    >
                      <option value="Prospect">Prospect</option>
                      <option value="Pending">Pending</option>
                      <option value="Completed">Completed</option>
                      <option value="Scheduled">Scheduled</option>
                      <option value="Cancelled">Cancelled</option>
                    </Select>
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="bold">Schedule Preference</FormLabel>
                    <Select
                      name="schedulePreference"
                      size="sm"
                      value={editModalCustomer.schedulePreference || 'Regular'}
                      onChange={handleEditModalInputChange}
                    >
                      <option value="Regular">Regular</option>
                      <option value="Weekend">Weekend</option>
                      <option value="Night">Night</option>
                      <option value="Online">Online</option>
                    </Select>
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="bold">Package Scope</FormLabel>
                    <Select
                      name="packageScope"
                      size="sm"
                      value={editModalCustomer.packageScope || 'Local'}
                      onChange={handleEditModalInputChange}
                    >
                      <option value="Local">Local</option>
                      <option value="International">International</option>
                    </Select>
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="bold">SMS</FormLabel>
                    <Select
                      name="sms"
                      size="sm"
                      value={editModalCustomer.sms || ''}
                      onChange={handleEditModalInputChange}
                    >
                      <option value="">Select SMS</option>
                      {SMS_CATEGORIES.map(cat => (
                        <option key={cat.key} value={cat.key}>
                          {cat.label}
                        </option>
                      ))}
                    </Select>
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="bold">Date</FormLabel>
                    <Input
                      name="date"
                      type="date"
                      size="sm"
                      value={editModalCustomer.date ? editModalCustomer.date.slice(0, 10) : ''}
                      onChange={handleEditModalInputChange}
                    />
                  </FormControl>
                </SimpleGrid>

                {/* If Completed Status, require Bank, Payment details & Documents */}
                {editModalCustomer.followupStatus === 'Completed' && (
                  <Box p={4} borderRadius="lg" bg="teal.50" borderWidth="1px" borderColor="teal.200">
                    <Flex align="center" gap={2} mb={3}>
                      <Icon as={FiAward} color="teal.600" />
                      <Text fontSize="sm" fontWeight="bold" color="teal.800">
                        Completed Sale Verification & Payment Details
                      </Text>
                    </Flex>

                    <SimpleGrid columns={{ base: 1, md: 3 }} spacing={3} mb={4}>
                      <FormControl isRequired>
                        <FormLabel fontSize="xs" fontWeight="bold">
                          Payment Option
                        </FormLabel>
                        <Select
                          name="paymentOption"
                          size="sm"
                          value={editModalCustomer.paymentOption || 'Full Payment'}
                          onChange={handleEditModalInputChange}
                          bg="white"
                          borderRadius="md"
                        >
                          <option value="Full Payment">Full Payment</option>
                          <option value="Installment">Installment</option>
                          <option value="Partial Payment">Partial Payment</option>
                          <option value="Scholarship / Discounted">Scholarship / Discounted</option>
                          <option value="Sponsored">Sponsored</option>
                        </Select>
                      </FormControl>

                      <FormControl isRequired>
                        <FormLabel fontSize="xs" fontWeight="bold">
                          Payment Bank
                        </FormLabel>
                        <Select
                          name="paymentBank"
                          size="sm"
                          value={editModalCustomer.paymentBank || ''}
                          onChange={handleEditModalInputChange}
                          placeholder="Select Ethiopian Bank"
                          bg="white"
                          borderRadius="md"
                        >
                          {editModalCustomer.paymentBank && !ETHIOPIAN_BANKS.includes(editModalCustomer.paymentBank) && (
                            <option value={editModalCustomer.paymentBank}>{editModalCustomer.paymentBank}</option>
                          )}
                          {ETHIOPIAN_BANKS.map(bank => (
                            <option key={bank} value={bank}>{bank}</option>
                          ))}
                        </Select>
                      </FormControl>

                      <FormControl>
                        <FormLabel fontSize="xs" fontWeight="bold">
                          FS Number <Text as="span" fontWeight="normal" color="gray.500">(optional)</Text>
                        </FormLabel>
                        <Input
                          name="fsNumber"
                          placeholder="e.g. FS-12345678"
                          size="sm"
                          borderRadius="md"
                          bg="white"
                          value={editModalCustomer.fsNumber || ''}
                          onChange={handleEditModalInputChange}
                        />
                      </FormControl>
                    </SimpleGrid>

                    <SimpleGrid templateColumns="repeat(auto-fit, minmax(min(100%, 240px), 1fr))" spacing={3}>
                      <ImageUploadCard
                        label="3×4 Passport Photo"
                        subtitle="PNG, JPG or WEBP"
                        buttonLabel="Upload Photo"
                        value={editModalCustomer.passportPhoto}
                        onChange={(val) => setEditModalCustomer(prev => ({ ...prev, passportPhoto: val }))}
                        onRemove={() => setEditModalCustomer(prev => ({ ...prev, passportPhoto: '' }))}
                        onPreview={(src, title) => setFullImageModal({
                          isOpen: true,
                          src,
                          title,
                          subtitle: editModalCustomer.customerName
                        })}
                      />

                      <ImageUploadCard
                        label="National ID Front (Optional)"
                        subtitle="PNG, JPG or WEBP"
                        buttonLabel="Upload Front"
                        value={editModalCustomer.nationalIdFrontImage}
                        onChange={(val) => setEditModalCustomer(prev => ({ ...prev, nationalIdFrontImage: val }))}
                        onRemove={() => setEditModalCustomer(prev => ({ ...prev, nationalIdFrontImage: '' }))}
                        onPreview={(src, title) => setFullImageModal({
                          isOpen: true,
                          src,
                          title,
                          subtitle: editModalCustomer.customerName
                        })}
                      />

                      <ImageUploadCard
                        label="National ID Back (Optional)"
                        subtitle="PNG, JPG or WEBP"
                        buttonLabel="Upload Back"
                        value={editModalCustomer.nationalIdBackImage}
                        onChange={(val) => setEditModalCustomer(prev => ({ ...prev, nationalIdBackImage: val }))}
                        onRemove={() => setEditModalCustomer(prev => ({ ...prev, nationalIdBackImage: '' }))}
                        onPreview={(src, title) => setFullImageModal({
                          isOpen: true,
                          src,
                          title,
                          subtitle: editModalCustomer.customerName
                        })}
                      />

                      <ImageUploadCard
                        label="Payment Receipt Screenshot (Required)"
                        subtitle="Bank slip or screenshot"
                        buttonLabel="Upload Receipt"
                        isRequired
                        value={editModalCustomer.paymentScreenshot}
                        onChange={(val) => setEditModalCustomer(prev => ({ ...prev, paymentScreenshot: val }))}
                        onRemove={() => setEditModalCustomer(prev => ({ ...prev, paymentScreenshot: '' }))}
                        onPreview={(src, title) => setFullImageModal({
                          isOpen: true,
                          src,
                          title,
                          subtitle: editModalCustomer.customerName
                        })}
                      />
                    </SimpleGrid>
                  </Box>
                )}

                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="bold">Customer Notes</FormLabel>
                  <Textarea
                    name="note"
                    size="sm"
                    rows={3}
                    value={editModalCustomer.note || ''}
                    onChange={handleEditModalInputChange}
                    placeholder="Enter follow-up notes..."
                  />
                </FormControl>

                {canUserEditField('supervisorComment', userRole) && (
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="bold">Supervisor Comment</FormLabel>
                    <Textarea
                      name="supervisorComment"
                      size="sm"
                      rows={2}
                      value={editModalCustomer.supervisorComment || ''}
                      onChange={handleEditModalInputChange}
                      placeholder="Supervisor feedback or comments..."
                    />
                  </FormControl>
                )}
              </VStack>
            )}
          </ModalBody>
          <ModalFooter bg="gray.50">
            <Button variant="outline" mr={3} size="sm" onClick={handleCloseEditModal}>
              Cancel
            </Button>
            <Button colorScheme="teal" size="sm" onClick={handleSaveEditModal}>
              Save Changes
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      {/* Customer Details Drawer */}
      <Drawer isOpen={isOpen} placement="right" onClose={onClose} size="lg">
        <DrawerOverlay />
        <DrawerContent>
          <DrawerCloseButton />
          <DrawerHeader bg="teal.500" color="white">
            Customer Details
          </DrawerHeader>
          <DrawerBody p={0}>
            {drawerCustomer && (
              <VStack align="stretch" spacing={0} divider={<Divider />}>
                {/* Basic Information Section */}
                <Box p={6}>
                  <Heading as="h3" size="md" mb={4} color="teal.600" pb={2} borderBottom="1px" borderColor="gray.200">
                    Basic Information
                  </Heading>
                  <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                    <Box>
                      <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Customer Name</Text>
                      <Text fontSize="md">{drawerCustomer.customerName || 'N/A'}</Text>
                    </Box>
                    <Box>
                      <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Gender</Text>
                      <Text fontSize="md">{drawerCustomer.gender || 'N/A'}</Text>
                    </Box>
                    <Box>
                      <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Training Title</Text>
                      <Text fontSize="md">
                        {(() => {
                          const title = drawerCustomer.contactTitle || 'N/A';
                          if (title.includes('ETB')) return title;
                          const details = getCourseDetails(title, drawerCustomer.courseId);
                          return details && details.price > 0 ? `${title} (ETB ${Number(details.price).toLocaleString()})` : title;
                        })()}
                      </Text>
                    </Box>
                    <Box>
                      <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Course Price</Text>
                      <Text fontSize="md">
                        {resolvedCoursePrice != null ? `ETB ${Number(resolvedCoursePrice).toLocaleString()}` : 'Add price in catalog'}
                      </Text>
                      {resolvedCoursePrice == null && (
                        <Text fontSize="xs" color="orange.600">Set a course price in Finance to enable commission.</Text>
                      )}
                    </Box>
                    <Box>
                      <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Phone</Text>
                      <Text fontSize="md">{drawerCustomer.phone || 'N/A'}</Text>
                    </Box>
                    <Box>
                      <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Email</Text>
                      <Text fontSize="md">{drawerCustomer.email || 'N/A'}</Text>
                    </Box>
                    {drawerCustomer.paymentOption && (
                      <Box>
                        <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Payment Option</Text>
                        <Badge colorScheme="purple" fontSize="sm" px={2} py={0.5} borderRadius="md">
                          {drawerCustomer.paymentOption}
                        </Badge>
                      </Box>
                    )}
                    {drawerCustomer.paymentBank && (
                      <Box>
                        <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Payment Bank</Text>
                        <Tag size="md" colorScheme="teal" borderRadius="full">
                          <TagLeftIcon as={FiCreditCard} />
                          <TagLabel>{drawerCustomer.paymentBank}</TagLabel>
                        </Tag>
                      </Box>
                    )}
                    {drawerCustomer.fsNumber && (
                      <Box>
                        <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>FS Number</Text>
                        <Tag size="md" colorScheme="blue" borderRadius="md">
                          <TagLeftIcon as={FiFileText} />
                          <TagLabel fontWeight="bold">{drawerCustomer.fsNumber}</TagLabel>
                        </Tag>
                      </Box>
                    )}
                  </SimpleGrid>
                </Box>

                {/* Status Information Section */}
                <Box p={6} bg="gray.50">
                  <Heading as="h3" size="md" mb={4} color="teal.600" pb={2} borderBottom="1px" borderColor="gray.300">
                    Status Information
                  </Heading>
                  <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                    <Box>
                      <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Call Status</Text>
                      <Badge variant="solid" colorScheme={getStatusBadgeVariant(drawerCustomer.callStatus, 'call')} fontSize="md">
                        {drawerCustomer.callStatus || 'N/A'}
                      </Badge>
                    </Box>
                    <Box>
                      <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Follow-up Status</Text>
                      <Badge variant="solid" colorScheme={getStatusBadgeVariant(drawerCustomer.followupStatus, 'followup')} fontSize="md">
                        {drawerCustomer.followupStatus || 'N/A'}
                      </Badge>
                    </Box>
                    <Box>
                      <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Schedule Preference</Text>
                      <Text fontSize="md">{drawerCustomer.schedulePreference || 'N/A'}</Text>
                    </Box>
                    <Box>
                      <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Date</Text>
                      <Text fontSize="md">{drawerCustomer.date ? formatDate(drawerCustomer.date) : 'N/A'}</Text>
                    </Box>
                  </SimpleGrid>
                </Box>

                {/* Verification & Payment Documents Section */}
                {(drawerCustomer.passportPhoto || drawerCustomer.nationalIdFrontImage || drawerCustomer.nationalIdBackImage || drawerCustomer.paymentScreenshot || drawerCustomer.paymentBank || drawerCustomer.fsNumber) && (
                  <Box p={6}>
                    <Heading as="h3" size="md" mb={4} color="teal.600" pb={2} borderBottom="1px" borderColor="gray.200">
                      Verification & Payment Documents
                    </Heading>
                    <SimpleGrid columns={{ base: 1, sm: 2, md: 4 }} spacing={4}>
                      <Box p={3} borderRadius="lg" borderWidth="1px" borderColor="gray.200" bg="gray.50">
                        <Text fontSize="xs" fontWeight="bold" color="gray.600" mb={2}>3×4 Passport Photo</Text>
                        {drawerCustomer.passportPhoto ? (
                          <Box
                            h="120px"
                            borderRadius="md"
                            overflow="hidden"
                            cursor="pointer"
                            bg="blackAlpha.100"
                            display="flex"
                            alignItems="center"
                            justifyContent="center"
                            onClick={() => setFullImageModal({
                              isOpen: true,
                              src: drawerCustomer.passportPhoto,
                              title: '3×4 Passport Photo',
                              subtitle: drawerCustomer.customerName
                            })}
                          >
                            <Image src={drawerCustomer.passportPhoto} alt="Passport Photo" maxH="100%" maxW="100%" objectFit="contain" />
                          </Box>
                        ) : (
                          <Text fontSize="xs" color="gray.400" fontStyle="italic">Not uploaded</Text>
                        )}
                      </Box>

                      <Box p={3} borderRadius="lg" borderWidth="1px" borderColor="gray.200" bg="gray.50">
                        <Text fontSize="xs" fontWeight="bold" color="gray.600" mb={2}>National ID (Front)</Text>
                        {drawerCustomer.nationalIdFrontImage ? (
                          <Box
                            h="120px"
                            borderRadius="md"
                            overflow="hidden"
                            cursor="pointer"
                            bg="blackAlpha.100"
                            display="flex"
                            alignItems="center"
                            justifyContent="center"
                            onClick={() => setFullImageModal({
                              isOpen: true,
                              src: drawerCustomer.nationalIdFrontImage,
                              title: 'National ID (Front)',
                              subtitle: drawerCustomer.customerName
                            })}
                          >
                            <Image src={drawerCustomer.nationalIdFrontImage} alt="National ID Front" maxH="100%" maxW="100%" objectFit="contain" />
                          </Box>
                        ) : (
                          <Text fontSize="xs" color="gray.400" fontStyle="italic">Not uploaded</Text>
                        )}
                      </Box>

                      <Box p={3} borderRadius="lg" borderWidth="1px" borderColor="gray.200" bg="gray.50">
                        <Text fontSize="xs" fontWeight="bold" color="gray.600" mb={2}>National ID (Back)</Text>
                        {drawerCustomer.nationalIdBackImage ? (
                          <Box
                            h="120px"
                            borderRadius="md"
                            overflow="hidden"
                            cursor="pointer"
                            bg="blackAlpha.100"
                            display="flex"
                            alignItems="center"
                            justifyContent="center"
                            onClick={() => setFullImageModal({
                              isOpen: true,
                              src: drawerCustomer.nationalIdBackImage,
                              title: 'National ID (Back)',
                              subtitle: drawerCustomer.customerName
                            })}
                          >
                            <Image src={drawerCustomer.nationalIdBackImage} alt="National ID Back" maxH="100%" maxW="100%" objectFit="contain" />
                          </Box>
                        ) : (
                          <Text fontSize="xs" color="gray.400" fontStyle="italic">Not uploaded</Text>
                        )}
                      </Box>

                      <Box p={3} borderRadius="lg" borderWidth="1px" borderColor="gray.200" bg="gray.50">
                        <Text fontSize="xs" fontWeight="bold" color="gray.600" mb={2}>Payment Receipt</Text>
                        {drawerCustomer.paymentScreenshot ? (
                          <Box
                            h="120px"
                            borderRadius="md"
                            overflow="hidden"
                            cursor="pointer"
                            bg="blackAlpha.100"
                            display="flex"
                            alignItems="center"
                            justifyContent="center"
                            onClick={() => setFullImageModal({
                              isOpen: true,
                              src: drawerCustomer.paymentScreenshot,
                              title: 'Payment Receipt',
                              subtitle: `${drawerCustomer.customerName} - ${drawerCustomer.paymentBank || 'Bank'}`
                            })}
                          >
                            <Image src={drawerCustomer.paymentScreenshot} alt="Payment Receipt" maxH="100%" maxW="100%" objectFit="contain" />
                          </Box>
                        ) : (
                          <Text fontSize="xs" color="gray.400" fontStyle="italic">Not uploaded</Text>
                        )}
                      </Box>
                    </SimpleGrid>
                  </Box>
                )}

                {/* Commission Information Section - Only show if customer has completed status */}
                {drawerCustomer.followupStatus === 'Completed' && (
                  <Box p={6}>
                    <Heading as="h3" size="md" mb={4} color="teal.600" pb={2} borderBottom="1px" borderColor="gray.200">
                      Commission Details
                    </Heading>
                    <VStack align="stretch" spacing={4}>
                      <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                        <Box p={4} bg="blue.50" borderRadius="md" border="1px" borderColor="blue.100">
                          <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Course Price</Text>
                          <Text fontSize="xl" fontWeight="bold" color="blue.600">
                            {resolvedCoursePrice != null ? `ETB ${Number(resolvedCoursePrice).toFixed(2)}` : 'Add price in catalog'}
                          </Text>
                        </Box>
                        <Box p={4} bg="green.50" borderRadius="md" border="1px" borderColor="green.100">
                          <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Gross Commission (7%)</Text>
                          <Text fontSize="xl" fontWeight="bold" color="green.600">
                            ETB {resolvedCommission?.grossCommission ? resolvedCommission.grossCommission.toFixed(2) : '0.00'}
                          </Text>
                        </Box>
                      </SimpleGrid>
                      
                      {resolvedCommission ? (
                        <>
                          <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                            <Box p={4} bg="orange.50" borderRadius="md" border="1px" borderColor="orange.100">
                              <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Commission Tax (0.075%)</Text>
                              <Text fontSize="xl" fontWeight="bold" color="orange.600">
                                ETB {resolvedCommission?.commissionTax ? resolvedCommission.commissionTax.toFixed(2) : '0.00'}
                              </Text>
                            </Box>
                            <Box p={4} bg="teal.50" borderRadius="md" border="1px" borderColor="teal.100">
                              <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={1}>Net Commission</Text>
                              <Text fontSize="2xl" fontWeight="bold" color="teal.600">
                                ETB {resolvedCommission?.netCommission ? resolvedCommission.netCommission.toFixed(2) : '0.00'}
                              </Text>
                            </Box>
                          </SimpleGrid>
                        </>
                      ) : (
                        <Text fontSize="sm" color="gray.500">Commission data not available</Text>
                      )}
                    </VStack>
                  </Box>
                )}

                {/* Notes Section */}
                <Box p={6}>
                  <Heading as="h3" size="md" mb={4} color="teal.600" pb={2} borderBottom="1px" borderColor="gray.200">
                    Notes
                  </Heading>
                  <VStack align="stretch" spacing={4}>
                    <Box>
                      <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={2}>Customer Notes</Text>
                      <Box p={3} bg="gray.50" borderRadius="md" minH="60px">
                        <Text whiteSpace="pre-wrap" fontSize="sm">
                          {drawerCustomer.note || 'No notes available'}
                        </Text>
                      </Box>
                    </Box>
                    <Box>
                      <Text fontSize="sm" fontWeight="bold" color="gray.600" mb={2}>Supervisor Comment</Text>
                      <Box p={3} bg="gray.50" borderRadius="md" minH="60px">
                        <Text whiteSpace="pre-wrap" fontSize="sm">
                          {drawerCustomer.supervisorComment || 'No comments available'}
                        </Text>
                      </Box>
                    </Box>
                  </VStack>
                </Box>
              </VStack>
            )}
          </DrawerBody>
          <DrawerFooter bg="gray.50" justify="space-between">
            <Button
              leftIcon={<EditIcon />}
              colorScheme="teal"
              size="sm"
              onClick={() => {
                const target = drawerCustomer;
                onClose();
                handleOpenEditModal(target);
              }}
            >
              Edit Customer
            </Button>
            <Button variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      {/* Full Image Preview Modal */}
      <Modal
        isOpen={fullImageModal.isOpen}
        onClose={() => setFullImageModal({ isOpen: false, src: '', title: '', subtitle: '' })}
        size="2xl"
        isCentered
      >
        <ModalOverlay />
        <ModalContent bg="gray.900" color="white" borderRadius="xl" overflow="hidden">
          <ModalHeader borderBottomWidth="1px" borderColor="whiteAlpha.200">
            <Flex justify="space-between" align="center" pr={8}>
              <Box>
                <Text fontSize="md" fontWeight="bold">{fullImageModal.title}</Text>
                {fullImageModal.subtitle && <Text fontSize="xs" color="gray.400">{fullImageModal.subtitle}</Text>}
              </Box>
            </Flex>
          </ModalHeader>
          <ModalCloseButton color="white" />
          <ModalBody p={4} display="flex" justifyContent="center" alignItems="center" bg="blackAlpha.800">
            {fullImageModal.src && (
              <Image
                src={fullImageModal.src}
                alt={fullImageModal.title}
                maxH="70vh"
                maxW="100%"
                objectFit="contain"
                borderRadius="md"
              />
            )}
          </ModalBody>
          <ModalFooter borderTopWidth="1px" borderColor="whiteAlpha.200" justifyContent="space-between">
            {fullImageModal.src && (
              <Button
                as="a"
                href={fullImageModal.src}
                download={`${(fullImageModal.title || 'document').replace(/\s+/g, '_')}.jpg`}
                size="sm"
                colorScheme="teal"
                leftIcon={<Icon as={FiDownload} />}
              >
                Download
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              color="white"
              onClick={() => setFullImageModal({ isOpen: false, src: '', title: '', subtitle: '' })}
            >
              Close
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      {/* Send SMS Modal */}
      <Modal isOpen={smsModal.isOpen} onClose={handleCloseSmsModal} size="lg" isCentered>
        <ModalOverlay />
        <ModalContent borderRadius="xl" overflow="hidden">
          <ModalHeader bg="teal.600" color="white" py={4}>
            <Flex align="center" gap={2}>
              <Icon as={FiMessageSquare} boxSize={5} />
              <Box>
                <Text fontSize="md" fontWeight="bold">Send SMS to Customer</Text>
                <Text fontSize="xs" fontWeight="normal" color="teal.100">
                  {smsModal.customer?.customerName || 'Customer'}
                </Text>
              </Box>
            </Flex>
          </ModalHeader>
          <ModalCloseButton color="white" />
          <ModalBody py={5} px={6}>
            <VStack spacing={4} align="stretch">
              <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={3}>
                <FormControl isRequired>
                  <FormLabel fontSize="xs" fontWeight="bold">Customer Phone</FormLabel>
                  <Input
                    size="sm"
                    borderRadius="md"
                    value={smsModal.phone}
                    onChange={(e) => setSmsModal(prev => ({ ...prev, phone: e.target.value }))}
                    placeholder="e.g. +251911234567"
                  />
                </FormControl>
                <FormControl isRequired>
                  <FormLabel fontSize="xs" fontWeight="bold">SMS Category</FormLabel>
                  <Select
                    size="sm"
                    borderRadius="md"
                    value={smsModal.category}
                    onChange={(e) => handleSmsCategoryChange(e.target.value)}
                  >
                    {SMS_CATEGORIES.map(cat => (
                      <option key={cat.key} value={cat.key}>
                        {cat.label}
                      </option>
                    ))}
                  </Select>
                </FormControl>
              </SimpleGrid>

              <FormControl isRequired>
                <Flex justify="space-between" align="center" mb={1}>
                  <FormLabel fontSize="xs" fontWeight="bold" mb={0}>
                    Message Body
                  </FormLabel>
                  <Text fontSize="2xs" color={smsModal.body.length > 160 ? 'orange.500' : 'gray.500'}>
                    {smsModal.body.length} characters ({Math.max(1, Math.ceil(smsModal.body.length / 160))} SMS)
                  </Text>
                </Flex>
                <Textarea
                  size="sm"
                  rows={4}
                  borderRadius="md"
                  value={smsModal.body}
                  onChange={(e) => setSmsModal(prev => ({ ...prev, body: e.target.value }))}
                  placeholder="Enter SMS message body..."
                />
              </FormControl>
            </VStack>
          </ModalBody>
          <ModalFooter bg="gray.50" borderTopWidth="1px" borderColor="gray.200" gap={2}>
            <Button variant="ghost" size="sm" onClick={handleCloseSmsModal}>
              Cancel
            </Button>
            <Button
              variant="outline"
              colorScheme="teal"
              size="sm"
              leftIcon={<Icon as={FiExternalLink} />}
              onClick={handleOpenNativeSms}
            >
              Open in SMS App
            </Button>
            <Button
              colorScheme="teal"
              size="sm"
              leftIcon={<Icon as={FiSend} />}
              isLoading={smsModal.sending}
              onClick={handleSendSms}
            >
              Send SMS
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </Box>
  );
};

export default FollowupCustomerTable;
