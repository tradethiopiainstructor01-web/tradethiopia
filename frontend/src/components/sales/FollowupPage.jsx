import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Box, 
  Heading, 
  Button, 
  useToast, 
  Spinner, 
  Flex, 
  useColorModeValue,
  SimpleGrid,
  Card,
  CardBody,
  Stat,
  StatLabel,
  StatNumber,
  StatHelpText,
  StatArrow,
  Select,
  Checkbox,
  Menu,
  MenuButton,
  MenuList,
  MenuItem,
  Input,
  InputGroup,
  InputLeftElement,
  InputRightElement,
  IconButton,
  Icon,
  Text,
  HStack,
  Badge,
  Tabs,
  TabList,
  TabPanels,
  Tab,
  TabPanel,
  Divider,
  Tooltip
} from '@chakra-ui/react';
import { AddIcon, SearchIcon, CloseIcon } from '@chakra-ui/icons';
import { 
  FiUser, 
  FiUsers,
  FiPhone, 
  FiCheckCircle, 
  FiTrendingUp, 
  FiDollarSign,
  FiClock,
  FiDownload,
  FiUpload,
  FiCalendar,
  FiX,
  FiLayers,
  FiAlertTriangle,
  FiPackage,
  FiRefreshCw
} from 'react-icons/fi';
import FollowupCustomerTable from './FollowupCustomerTable';
import FollowupCompletedTable from './FollowupCompletedTable';
import PackageSalesTable from './PackageSalesTable';
import PackageSalesTab from './PackageSalesTab';
import { getMissingSalesFields, joinPersonName, splitPersonName } from '../../utils/personName';
import { getAllCustomers, getInitialCustomers, createCustomer, updateCustomer, deleteCustomer } from '../../services/customerService';
import { QUEUED_TOAST } from '../../offline/send';
import { fetchExternalCourses as fetchCoursesApi } from '../../services/api';
import { fetchPackages } from '../../services/packageService';
import { DEFAULT_ENISRA_PACKAGES } from '../../constants/enisraPackages';
import axios from '../../services/axiosInstance';
import { isMissingDocuments } from '../../utils/salesDocuments';

const sortCoursesAlphabetically = (items) => [...items].sort((a, b) =>
  String(a?.shortName || a?.name || '').localeCompare(String(b?.shortName || b?.name || ''), undefined, { sensitivity: 'base' })
);

const defaultCoursesRaw = [
  { _id: 'external-seed-0', name: 'Logistic', price: 9917 },
  { _id: 'external-seed-1', name: 'Stock market', price: 9917 },
  { _id: 'external-seed-2', name: 'digital marketing', price: 9917 },
  { _id: 'external-seed-3', name: 'International trade', price: 9917 },
  { _id: 'external-seed-4', name: 'Barista', price: 19899.99 },
  { _id: 'external-seed-5', name: 'Coffee cupping', price: 35000 },
  { _id: 'external-seed-6', name: 'coldcall', price: 0 },
];

const defaultCourses = defaultCoursesRaw.map(c => ({
  _id: c._id,
  name: c.price > 0 ? `${c.name} (ETB ${Number(c.price).toLocaleString()})` : c.name,
  shortName: c.name,
  price: c.price,
  isTrainingCourse: true
}));

const FollowupPage = ({ documentsOnly = false, packageComponent = null, packageTabLabel = 'Package Sales', isEnisra = false }) => {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState({
    total: 0,
    new: 0,
    active: 0,
    completedDeals: 0,
    calledCustomers: 0,
    totalCommission: 0
  });
  const [filters, setFilters] = useState({
    search: '',
    callStatus: '',
    followupStatus: '',
    sortBy: 'date'
  });
  const [scheduleFilter, setScheduleFilter] = useState('');
  const [exportColumns, setExportColumns] = useState({
    'Customer Name': true,
    'Gender': true,
    'Contact Title': true,
    'Phone': true,
    'Call Status': true,
    'Follow-up Status': true,
    'Schedule': true,
    'Date': true,
    'Email': true,
    'Note': true,
    'Supervisor Comment': true
  });
  const toast = useToast();

  // Date filter states
  const [dateFilterType, setDateFilterType] = useState('All'); // All | DateRange | Week | Year
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [weekValue, setWeekValue] = useState(''); // yyyy-Www
  const [yearValue, setYearValue] = useState('');
  const [courses, setCourses] = useState(defaultCourses);
  const [isImportingCustomers, setIsImportingCustomers] = useState(false);
  const customerImportRef = useRef(null);

  const headerColor = useColorModeValue('gray.700', 'white');
  const cardBg = useColorModeValue('white', 'gray.800');
  const borderColor = useColorModeValue('gray.200', 'gray.700');
  const secondaryTextColor = useColorModeValue('gray.600', 'gray.400');

  useEffect(() => {
    // Load customers first so client-side prospect count is computed correctly,
    // then fetch server stats to merge, avoiding overwriting with stale local state.
    const init = async () => {
      await Promise.all([fetchCustomers(), fetchStats(), loadCourses()]);
    };
    init();
  }, []);

  useEffect(() => {
    loadCourses();
  }, [isEnisra]);

  useEffect(() => {
    const total = computeTotalCommission(customers);
    setStats(prev => ({ ...prev, totalCommission: total }));
  }, [customers]);

  // active tab: customers only (product followups removed)
  const [activeTab, setActiveTab] = useState('customers');

  const loadCourses = async () => {
    try {
      // 1. Fetch training courses from sales external courses API
      let trainingCourses = [];
      try {
        const rawData = await fetchCoursesApi();
        if (Array.isArray(rawData) && rawData.length > 0) {
          trainingCourses = rawData.map(c => {
            const rawName = c?.name || c?.title || c?.courseName;
            if (!rawName) return null;
            const priceRaw = c?.price ?? c?.amount ?? c?.cost ?? 0;
            const price = typeof priceRaw === 'number' ? priceRaw : Number(priceRaw) || 0;
            return {
              _id: c?._id || c?.id || rawName.toLowerCase().replace(/\s+/g, '-'),
              name: price > 0 ? `${rawName} (ETB ${Number(price).toLocaleString()})` : rawName,
              shortName: rawName,
              price,
              isTrainingCourse: true
            };
          }).filter(Boolean);
        }
      } catch (err) {
        console.warn('Failed to fetch external courses, using fallback:', err.message);
      }
      if (!trainingCourses.length) {
        trainingCourses = defaultCourses;
      } else {
        trainingCourses = sortCoursesAlphabetically(trainingCourses);
      }

      // 2. If Enisra dashboard: combine Enisra Packages + Sales Training Courses!
      if (isEnisra) {
        let pkgs = [];
        try {
          const pkgData = await fetchPackages('Enisra');
          pkgs = Array.isArray(pkgData) && pkgData.length > 0 ? pkgData : DEFAULT_ENISRA_PACKAGES;
        } catch {
          pkgs = DEFAULT_ENISRA_PACKAGES;
        }

        const normalizedPkgs = pkgs.map(p => ({
          _id: p._id || `enisra-pkg-${p.packageNumber}`,
          name: `Enisra Package ${p.packageNumber} (ETB ${Number(p.price || 0).toLocaleString()})`,
          shortName: `Enisra Package ${p.packageNumber}`,
          packageNumber: p.packageNumber,
          price: Number(p.price) || 0,
          services: p.services || [],
          description: p.description || '',
          isEnisraPackage: true
        })).sort((a, b) => a.packageNumber - b.packageNumber);

        // Put Enisra Packages FIRST, followed by the Training Courses
        setCourses([...normalizedPkgs, ...trainingCourses]);
        return;
      }

      // If standard sales dashboard: show training courses with visible prices
      setCourses(trainingCourses);
    } catch (err) {
      console.error('Error in loadCourses:', err);
      setCourses(defaultCourses);
    }
  };

  const computeTotalCommission = (items = []) => {
    if (!Array.isArray(items)) return 0;
    return items.reduce((sum, customer) => {
      if (!customer || customer.followupStatus !== 'Completed') return sum;
      const netCommission = Number(customer?.commission?.netCommission ?? 0);
      return sum + (Number.isFinite(netCommission) ? netCommission : 0);
    }, 0);
  };

  const fetchStats = async () => {
    try {
      const response = await axios.get('/sales-customers/stats');
      // Merge server stats while keeping any client-derived values (like totalCommission)
      setStats(prev => ({ ...prev, ...response.data }));
      try {
          const prospectCount = (customers || []).filter(c => (c.followupStatus || '').toString().toLowerCase() === 'prospect').length;
          setStats(prev => ({ ...prev, new: prospectCount }));
      } catch (err) {
        // ignore
      }
    } catch (err) {
      console.error('Error fetching stats:', err);
    }
  };

  const fetchCustomers = async () => {
    try {
      setLoading(true);
      // Paint one table page first; refresh the complete client-side data set in
      // the background so existing filters/export behavior remains unchanged.
      const initial = await getInitialCustomers(25);
      const data = initial.data;
      // Map the data to match the expected structure in the table
      const mappedData = data.map(customer => ({
        ...customer,
        contactTitle: customer.contactTitle || customer.courseName || '',
        _id: customer._id,
        id: customer._id,
        date: customer.date || customer.createdAt || new Date().toISOString(),
        schedulePreference: customer.schedulePreference || customer.schedule || 'Regular'
      }));
      setCustomers(mappedData);
      // compute active prospects locally (followupStatus === 'Prospect')
      try {
            const prospectCount = mappedData.filter(c => (c.followupStatus || '').toString().toLowerCase() === 'prospect').length;
            setStats(prev => ({ ...prev, new: prospectCount }));
      } catch (err) {
        // ignore
      }
      setError(null);
      setLoading(false);

      if (initial.total > data.length) {
        getAllCustomers().then((allCustomers) => {
          const allMapped = allCustomers.map(customer => ({
            ...customer,
            contactTitle: customer.contactTitle || customer.courseName || '',
            _id: customer._id,
            id: customer._id,
            date: customer.date || customer.createdAt || new Date().toISOString(),
            schedulePreference: customer.schedulePreference || customer.schedule || 'Regular'
          }));
          setCustomers(allMapped);
          const prospectCount = allMapped.filter(c => (c.followupStatus || '').toString().toLowerCase() === 'prospect').length;
          setStats(prev => ({ ...prev, new: prospectCount }));
        }).catch((err) => console.error('Background customer refresh failed:', err));
      }
    } catch (err) {
      setError('Failed to fetch customers: ' + err.message);
      console.error('Error fetching customers:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = async (customerData) => {
    const payload = { ...customerData };
    if (!payload.customerName || !payload.customerName.trim()) {
      payload.customerName = payload.contactTitle || 'New Customer';
    }
    payload.callStatus = payload.callStatus || 'Not Called';
    payload.followupStatus = payload.followupStatus || 'Pending';
    payload.schedulePreference = payload.schedulePreference || 'Regular';
    // Backend expects commission to be an ObjectId; drop client-calculated object to avoid cast errors
    if (payload.commission && typeof payload.commission !== 'string') {
      delete payload.commission;
    }

    const temporaryId = `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const pendingCustomer = {
      ...payload,
      _id: temporaryId,
      id: temporaryId,
      date: new Date().toISOString(),
      _saving: true,
    };
    setCustomers((previous) => [...previous, pendingCustomer]);

    try {
      const newCustomer = await createCustomer(payload);
      // Map the new customer to match the expected structure
      const mappedCustomer = {
        ...newCustomer,
        _id: newCustomer._id,
        id: newCustomer._id,
        date: newCustomer.date || newCustomer.createdAt || new Date().toISOString(),
        schedulePreference: newCustomer.schedulePreference || newCustomer.schedule || 'Regular'
      };
      setCustomers(prev => {
        const next = prev.map((customer) => customer.id === temporaryId ? mappedCustomer : customer);
        // update active prospects count
        try {
              const prospectCount = next.filter(c => (c.followupStatus || '').toString().toLowerCase() === 'prospect').length;
              setStats(prevS => ({ ...prevS, new: prospectCount }));
        } catch (err) {}
        return next;
      });
      // Refresh stats
      fetchStats();
      if (isMissingDocuments(newCustomer)) {
        toast({ title: 'Follow-up completed — submit the payment slip', description: 'Please upload the payment slip for this sale.', status: 'info', duration: 9000, isClosable: true });
      }
      return true;
    } catch (err) {
      setCustomers((previous) => previous.filter((customer) => customer.id !== temporaryId));
      toast({
        title: "Error adding customer",
        description: err.response?.data?.message || err.message || "Failed to add customer",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
      return false;
    }
  };

  const handleAddProduct = async (data) => {
    try {
      const newItem = await createProductFollowup(data);
      const mapped = { ...newItem, _id: newItem._id, id: newItem._id, date: newItem.date || newItem.createdAt || new Date().toISOString(), schedulePreference: newItem.schedulePreference || 'Regular' };
      setProductFollowups(prev => [...prev, mapped]);
    } catch (err) {
      toast({ title: 'Error adding product followup', description: err.message || 'Failed to add', status: 'error', duration: 3000, isClosable: true });
    }
  };

  const handleUpdate = async (id, customerData) => {
    // Optimistic update: apply change locally immediately
    let previousCustomers;
    const targetId = id || customerData?._id || customerData?.id;
    if (!targetId) return;

    try {
      setCustomers(prev => {
        previousCustomers = prev;
        const next = prev.map(cust => (cust.id === targetId || cust._id === targetId) ? { ...cust, ...customerData } : cust);
        try {
          const prospectCount = next.filter(c => (c.followupStatus || '').toString().toLowerCase() === 'prospect').length;
          setStats(prevS => ({ ...prevS, new: prospectCount }));
        } catch (err) {}
        return next;
      });

      // Fire the API update in background
      const updatedCustomer = await updateCustomer(targetId, customerData);
      // Reconcile with server response (ensure ids and dates are normalized)
      const mappedCustomer = {
        ...updatedCustomer,
        _id: updatedCustomer._id || targetId,
        id: updatedCustomer._id || targetId,
        date: updatedCustomer.date || updatedCustomer.createdAt || new Date().toISOString(),
        schedulePreference: updatedCustomer.schedulePreference || updatedCustomer.schedule || 'Regular'
      };
      setCustomers(prev => prev.map(cust => (cust.id === targetId || cust._id === targetId) ? mappedCustomer : cust));
      window.dispatchEvent(new Event('sales:documents-updated'));
      // Refresh stats after successful save
      fetchStats();
      const needsDocuments = isMissingDocuments(mappedCustomer);
      if (updatedCustomer.pendingSync) {
        toast(QUEUED_TOAST);
        return true;
      }
      toast({
        title: needsDocuments ? "Follow-up completed — submit the payment slip" : "Customer updated",
        description: needsDocuments ? 'Please upload the payment slip for this sale.' : undefined,
        status: needsDocuments ? "info" : "success",
        duration: needsDocuments ? 9000 : 2500,
        isClosable: true,
      });
      return true;
    } catch (err) {
      // Revert optimistic update on error
      if (previousCustomers) setCustomers(previousCustomers);
      toast({
        title: "Error updating customer",
        description: err.response?.data?.message || err.message || "Failed to update customer",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
      return false;
    }
  };

  const handleDelete = async (id) => {
    if (!id) return;
    try {
      await deleteCustomer(id);
      setCustomers(prev => {
        const next = prev.filter(cust => cust.id !== id && cust._id !== id);
        try {
          const prospectCount = next.filter(c => (c.followupStatus || '').toString().toLowerCase() === 'prospect').length;
          setStats(prevS => ({ ...prevS, new: prospectCount }));
        } catch (err) {}
        return next;
      });
      // Refresh stats
      fetchStats();
      toast({
        title: "Customer deleted",
        status: "info",
        duration: 2500,
        isClosable: true,
      });
    } catch (err) {
      toast({
        title: "Error deleting customer",
        description: err.message || "Failed to delete customer",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    }
  };

  const handleDeleteProduct = async (id) => {
    try {
      await deleteProductFollowup(id);
      setProductFollowups(prev => prev.filter(p => p._id !== id));
    } catch (err) {
      toast({ title: 'Error deleting product followup', description: err.message || 'Failed to delete', status: 'error', duration: 3000, isClosable: true });
    }
  };

  const handleUpdateProduct = async (id, data) => {
    let previous;
    try {
      setProductFollowups(prev => {
        previous = prev;
        return prev.map(p => p._id === id ? { ...p, ...data } : p);
      });
      const updated = await updateProductFollowup(id, data);
      const mapped = { ...updated, _id: updated._id, id: updated._id, date: updated.date || updated.createdAt || new Date().toISOString(), schedulePreference: updated.schedulePreference || 'Regular' };
      setProductFollowups(prev => prev.map(p => p._id === id ? mapped : p));
    } catch (err) {
      if (previous) setProductFollowups(previous);
      toast({ title: 'Error updating product followup', description: err.message || 'Failed to update', status: 'error', duration: 3000, isClosable: true });
    }
  };

  // Filter customers based on filters
  const normalizeStatus = (value) => {
    if (value == null) return '';
    return value.toString().trim().toLowerCase();
  };

  const filteredCustomers = useMemo(() => {
    return (customers || []).filter(customer => {
      // Search filter
      if (filters.search) {
        const searchTerm = filters.search.toLowerCase();
        const matchesSearch = 
          (customer.customerName && customer.customerName.toLowerCase().includes(searchTerm)) ||
          (customer.contactTitle && customer.contactTitle.toLowerCase().includes(searchTerm)) ||
          (customer.phone && customer.phone.toLowerCase().includes(searchTerm)) ||
          (customer.email && customer.email.toLowerCase().includes(searchTerm));
        if (!matchesSearch) return false;
      }
      const followupStatusNormalized = normalizeStatus(customer.followupStatus);
      if (followupStatusNormalized === 'imported') {
        return false;
      }

      // Call status filter
      if (filters.callStatus && customer.callStatus !== filters.callStatus) {
        return false;
      }
      
      // Follow-up status filter
      if (filters.followupStatus) {
        const filterStatusNormalized = normalizeStatus(filters.followupStatus);
        if (filterStatusNormalized === 'not imported') {
          if (followupStatusNormalized === 'imported') {
            return false;
          }
        } else if (followupStatusNormalized !== filterStatusNormalized) {
          return false;
        }
      }
      // Schedule filter
      if (scheduleFilter && (customer.schedulePreference || '') !== scheduleFilter) {
        return false;
      }
      
      return true;
    });
  }, [customers, filters.search, filters.callStatus, filters.followupStatus, scheduleFilter]);

  // Apply optional date-based filtering on top of the current filters
  const normalizeDate = (d) => {
    if (!d) return null;
    const dt = new Date(d);
    if (Number.isNaN(dt.getTime())) return null;
    return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  };

  const weekToRange = (weekStr) => {
    if (!weekStr) return [null, null];
    // weekStr is like 2025-W48 or 2025-W48
    const parts = weekStr.split('-W');
    if (parts.length !== 2) return [null, null];
    const year = parseInt(parts[0], 10);
    const week = parseInt(parts[1], 10);
    if (!year || !week) return [null, null];
    // Calculate ISO week start (Monday)
    const simple = new Date(Date.UTC(year, 0, 1 + (week - 1) * 7));
    const dow = simple.getUTCDay();
    const diff = (dow <= 4 ? dow - 1 : dow - 8);
    const weekStart = new Date(simple);
    weekStart.setUTCDate(simple.getUTCDate() - diff);
    const start = new Date(weekStart.getUTCFullYear(), weekStart.getUTCMonth(), weekStart.getUTCDate());
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return [start, end];
  };

  const dateFilteredCustomers = useMemo(() => {
    if (!filteredCustomers) return [];
    if (dateFilterType === 'All') return filteredCustomers;
    return filteredCustomers.filter(item => {
      const itemDate = normalizeDate(item.date || item.createdAt || item.updatedAt);
      if (!itemDate) return false;
      if (dateFilterType === 'DateRange') {
        const s = normalizeDate(startDate);
        const e = normalizeDate(endDate);
        if (!s || !e) return true; // if incomplete inputs, don't block
        return itemDate >= s && itemDate <= e;
      }
      if (dateFilterType === 'Day') {
        const d = normalizeDate(startDate);
        if (!d) return true;
        return itemDate.getTime() === d.getTime();
      }
      if (dateFilterType === 'Week') {
        const [s, e] = weekToRange(weekValue);
        if (!s || !e) return true;
        return itemDate >= s && itemDate <= e;
      }
      if (dateFilterType === 'Year') {
        const y = parseInt(yearValue, 10);
        if (!y) return true;
        return itemDate.getFullYear() === y;
      }
      return true;
    });
  }, [filteredCustomers, dateFilterType, startDate, endDate, weekValue, yearValue]);

  // Sort customers
  const sortedCustomers = useMemo(() => {
    return [...dateFilteredCustomers].sort((a, b) => {
      if (filters.sortBy === 'name') {
        return (a.customerName || '').localeCompare(b.customerName || '');
      } else if (filters.sortBy === 'callStatus') {
        return (a.callStatus || '').localeCompare(b.callStatus || '');
      } else if (filters.sortBy === 'followupStatus') {
        return (a.followupStatus || '').localeCompare(b.followupStatus || '');
      } else {
        // Default sort by date (newest first)
        const dateA = new Date(a.date || a.createdAt || 0);
        const dateB = new Date(b.date || b.createdAt || 0);
        return dateB - dateA;
      }
    });
  }, [dateFilteredCustomers, filters.sortBy]);

  const completedCount = useMemo(() => {
    return (customers || []).filter(c => (c.followupStatus || '').toString().trim().toLowerCase() === 'completed').length;
  }, [customers]);

  const missingDocumentsCount = useMemo(() => (customers || []).filter(isMissingDocuments).length, [customers]);

  const handleFilterChange = (filterName, value) => {
    setFilters(prev => ({
      ...prev,
      [filterName]: value
    }));
  };

  const normalizeEnumValue = (value, allowed) => {
    if (value === null || value === undefined || value === '') return undefined;
    const normalized = value.toString().trim().toLowerCase();
    if (!normalized) return undefined;
    return allowed.find(option => option.toLowerCase() === normalized);
  };

  const parseImportedNumber = (value) => {
    if (value === null || value === undefined || value === '') return undefined;
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    const numeric = parseFloat(String(value).replace(/[^0-9.-]/g, ''));
    return Number.isFinite(numeric) ? numeric : undefined;
  };

  const getImportValue = (row, keys) => {
    for (const key of keys) {
      if (row[key] !== undefined && row[key] !== null && row[key] !== '') {
        return row[key];
      }
    }
    return '';
  };

  const buildImportedCustomer = (row) => {
    const customerNameRaw = getImportValue(row, ['Customer Name', 'customerName', 'Customer', 'Name', 'Client Name', 'Company', 'Company Name']);
    const contactTitleRaw = getImportValue(row, ['Contact Title', 'contactTitle', 'Training', 'Course', 'Course Name', 'Product', 'Interest']);
    const emailRaw = getImportValue(row, ['Email', 'email']);
    const phoneRaw = getImportValue(row, ['Phone', 'phone', 'Phone Number', 'Mobile', 'Contact Phone']);
    const noteRaw = getImportValue(row, ['Note', 'Notes', 'note']);
    const supervisorCommentRaw = getImportValue(row, ['Supervisor Comment', 'supervisorComment']);
    const callStatusRaw = getImportValue(row, ['Call Status', 'callStatus']);
    const followupStatusRaw = getImportValue(row, ['Follow-up Status', 'Followup Status', 'Status', 'followupStatus']);
    const scheduleRaw = getImportValue(row, ['Schedule', 'Schedule Preference', 'schedulePreference']);
    const packageScopeRaw = getImportValue(row, ['Package Scope', 'packageScope', 'Scope']);
    const pipelineStatusRaw = getImportValue(row, ['Pipeline Status', 'pipelineStatus', 'Workflow Status']);
    const sourceRaw = getImportValue(row, ['Source', 'source']);
    const courseNameRaw = getImportValue(row, ['Course Name', 'Course', 'Training', 'contactTitle']);
    const coursePriceRaw = getImportValue(row, ['Course Price', 'coursePrice', 'Price', 'Amount', 'Fee']);
    const productInterestRaw = getImportValue(row, ['Product Interest', 'productInterest', 'Interest']);

    const genderRaw = getImportValue(row, ['Gender', 'gender', 'Sex']);
    const importedParts = {
      firstName: getImportValue(row, ['First Name', 'firstName']),
      lastName: getImportValue(row, ['Last Name', "Father's Name", 'Father Name', 'lastName']),
      grandfatherName: getImportValue(row, ['Grandfather Name', "Grandfather's Name", 'grandfatherName']),
    };
    // Separate name columns win; otherwise the full name is split into its parts.
    const customerName = joinPersonName(importedParts) || customerNameRaw.toString().trim();
    if (!customerName && !contactTitleRaw && !courseNameRaw && !emailRaw && !phoneRaw) return null;

    const payload = {
      customerName,
      ...splitPersonName(importedParts, customerName),
      gender: { f: 'Female', female: 'Female', m: 'Male', male: 'Male' }[genderRaw.toString().trim().toLowerCase()],
      contactTitle: contactTitleRaw ? contactTitleRaw.toString().trim() : undefined,
      email: emailRaw ? emailRaw.toString().trim().toLowerCase() : undefined,
      phone: phoneRaw ? phoneRaw.toString().trim() : undefined,
      note: noteRaw ? noteRaw.toString().trim() : undefined,
      supervisorComment: supervisorCommentRaw ? supervisorCommentRaw.toString().trim() : undefined,
      callStatus: normalizeEnumValue(callStatusRaw, ['Called', 'Not Called', 'Busy', 'No Answer', 'Callback', '2x Called']),
      // Imports carry no payment slip, so completed rows come in as Pending.
      followupStatus: normalizeEnumValue(followupStatusRaw, ['Prospect', 'Pending', 'Scheduled', 'Cancelled']),
      schedulePreference: normalizeEnumValue(scheduleRaw, ['Regular', 'Weekend', 'Night', 'Online']),
      packageScope: normalizeEnumValue(packageScopeRaw, ['Local', 'International']),
      pipelineStatus: normalizeEnumValue(pipelineStatusRaw, ['New', 'Pending Assignment', 'Assigned', 'In Progress', 'Closed']),
      source: normalizeEnumValue(sourceRaw, ['Reception', 'Sales', 'Followup', 'Other']),
      courseName: courseNameRaw ? courseNameRaw.toString().trim() : undefined,
      coursePrice: parseImportedNumber(coursePriceRaw),
      productInterest: productInterestRaw ? productInterestRaw.toString().trim() : undefined
    };

    return Object.fromEntries(Object.entries(payload).filter(([_, value]) => value !== undefined && value !== ''));
  };

  const runBatch = async (items, batchSize, worker) => {
    const results = [];
    for (let i = 0; i < items.length; i += batchSize) {
      const batch = items.slice(i, i + batchSize);
      const settled = await Promise.allSettled(batch.map(worker));
      results.push(...settled);
    }
    return results;
  };

  const handleImportCustomers = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsImportingCustomers(true);
    try {
      const XLSX = await import('xlsx');
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data, { type: 'array' });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) {
        throw new Error('No worksheet found in the selected file.');
      }
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], { defval: '' });
      if (!rows.length) {
        toast({
          title: 'No rows found',
          description: 'The selected file does not contain any rows to import.',
          status: 'warning',
          duration: 3000,
          isClosable: true
        });
        return;
      }

      const namedPayloads = rows.map(buildImportedCustomer).filter(Boolean);
      const payloads = namedPayloads.filter((payload) => !getMissingSalesFields({ ...payload, contactTitle: payload.contactTitle || payload.courseName }).length);
      const incompleteCount = namedPayloads.length - payloads.length;
      if (!payloads.length) {
        toast({
          title: 'Nothing to import',
          description: incompleteCount
            ? 'Every row needs a first, last and grandfather name, gender (Female/Male), phone number and training.'
            : 'No valid customer rows were found. Please check your column headers.',
          status: 'warning',
          duration: 3500,
          isClosable: true
        });
        return;
      }

      const results = await runBatch(payloads, 10, (payload) => createCustomer(payload));
      const successCount = results.filter(result => result.status === 'fulfilled').length;
      const failureCount = results.length - successCount;
      const skippedCount = rows.length - payloads.length;

      await Promise.all([fetchCustomers(), fetchStats()]);

      toast({
        title: 'Import complete',
        description: `Imported ${successCount} row(s). ${skippedCount ? `Skipped ${skippedCount}${incompleteCount ? ` (${incompleteCount} missing required information)` : ''}. ` : ''}${failureCount ? `Failed ${failureCount}.` : ''}`.trim(),
        status: failureCount || incompleteCount ? 'warning' : 'success',
        duration: incompleteCount ? 7000 : 4000,
        isClosable: true
      });
    } catch (err) {
      console.error('Customer import failed', err);
      toast({
        title: 'Import failed',
        description: err.message || 'Unable to import the selected file.',
        status: 'error',
        duration: 4000,
        isClosable: true
      });
    } finally {
      setIsImportingCustomers(false);
      event.target.value = '';
    }
  };

  // Export currently visible rows to XLSX (try sheetjs, fallback to CSV)
  const exportVisible = async () => {
    const allRows = sortedCustomers.map(c => ({
      'Customer Name': c.customerName || '',
      Gender: c.gender || '',
      'Contact Title': c.contactTitle || '',
      Phone: c.phone || '',
      'Call Status': c.callStatus || '',
      'Follow-up Status': c.followupStatus || '',
      Schedule: c.schedulePreference || '',
      Date: c.date ? new Date(c.date).toLocaleString() : '',
      Email: c.email || '',
      Note: c.note || '',
      'Supervisor Comment': c.supervisorComment || ''
    }));

    const rows = allRows.map(r => {
      const filtered = {};
      Object.keys(exportColumns).forEach(col => {
        if (exportColumns[col]) filtered[col] = r[col];
      });
      return filtered;
    });

    // Try to use xlsx if it's installed
    try {
      const XLSX = await import('xlsx');
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Followups');
      const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([wbout], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `followups_${new Date().toISOString().slice(0,10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast({ title: 'Export ready', description: 'Downloaded Excel file.', status: 'success', duration: 3000, isClosable: true });
      return;
    } catch (err) {
      // fall back to CSV
      try {
        const csvRows = [];
        const headers = Object.keys(rows[0] || {});
        csvRows.push(headers.join(','));
        for (const r of rows) {
          const line = headers.map(h => {
            const val = (r[h] ?? '').toString().replace(/"/g, '""');
            return `"${val}"`;
          }).join(',');
          csvRows.push(line);
        }
        const csvContent = csvRows.join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `followups_${new Date().toISOString().slice(0,10)}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast({ title: 'Export ready', description: 'Downloaded CSV file (Excel-compatible).', status: 'info', duration: 3000, isClosable: true });
        return;
      } catch (err2) {
        console.error('Export failed', err2);
        toast({ title: 'Export failed', description: 'Could not export data.', status: 'error', duration: 4000, isClosable: true });
      }
    }
  };

  if (documentsOnly) {
    if (loading) return <Flex justify="center" p={8}><Spinner color="teal.500" /><Text ml={3}>Loading document records...</Text></Flex>;
    if (error) return <Text role="alert" color="red.600" p={4}>{error}</Text>;
    return (
      <Box>
        <Text fontSize="sm" color={secondaryTextColor} px={4} pt={2}>
          Only completed follow-ups without a payment slip appear here. Use Edit to upload it.
        </Text>
        <FollowupCompletedTable documentsOnly customers={customers} courses={courses} onUpdate={handleUpdate} onDelete={handleDelete} />
      </Box>
    );
  }

  return (
    <Box pt={0} w="100%" minW={0}>
      <Box mb={5}>
        <Heading as="h1" fontSize={{ md: '26px', xl: '30px' }} lineHeight="1.15" color="#132238" _dark={{ color: 'gray.100' }} letterSpacing="-0.035em">
          Customer Followup
        </Heading>
        <Text mt={1} fontSize="sm" color="#64748b" _dark={{ color: 'gray.400' }}>Manage customer follow-ups, calls, and conversion progress.</Text>
      </Box>
      {/* <Heading 
        as="h1" 
        size={{ base: "lg", md: "xl" }} 
        color={headerColor}
        textAlign={{ base: "center", md: "left" }}
        fontWeight="bold"
        mb={6}
      >
        Sales Dashboard
      </Heading> */}
      
      {/* Stats Overview */}
      <SimpleGrid 
        columns={{ base: 1, sm: 2, md: 3, xl: 5 }} 
        spacing={{ base: 3, md: 4 }} 
        mb={5}
      >
        {/* Card 1: Total Customers */}
        <Box 
          bg={cardBg} 
          borderRadius="14px"
          borderWidth="1px" 
          borderColor={borderColor}
          p={3.5}
          boxShadow="0 6px 20px rgba(15, 23, 42, 0.055)"
          transition="all 0.25s ease"
          _hover={{ transform: "translateY(-3px)", boxShadow: "md", borderColor: "blue.300" }}
          position="relative"
          overflow="hidden"
        >
          <Flex align="center" justify="space-between">
            <Box>
              <Text fontSize="2xs" fontWeight="700" color={secondaryTextColor} textTransform="uppercase" letterSpacing="0.05em">
                Total Customers
              </Text>
              <Text fontSize="2xl" fontWeight="800" color="teal.600" _dark={{ color: 'teal.300' }} lineHeight="1.1" mt={1}>
                {stats.total}
              </Text>
              <Text fontSize="2xs" color="gray.400" mt={1}>All assigned leads</Text>
            </Box>
            <Box p={2.5} borderRadius="lg" bg="teal.50" color="teal.600" _dark={{ bg: 'whiteAlpha.100', color: 'teal.300' }}>
              <Icon as={FiUsers} boxSize={5} />
            </Box>
          </Flex>
        </Box>

        {/* Card 2: Completed Deals */}
        <Box 
          bg={cardBg} 
          borderRadius="14px"
          borderWidth="1px" 
          borderColor={borderColor}
          p={3.5}
          boxShadow="0 6px 20px rgba(15, 23, 42, 0.055)"
          transition="all 0.25s ease"
          _hover={{ transform: "translateY(-3px)", boxShadow: "md", borderColor: "green.300" }}
          position="relative"
          overflow="hidden"
        >
          <Flex align="center" justify="space-between">
            <Box>
              <Text fontSize="2xs" fontWeight="700" color={secondaryTextColor} textTransform="uppercase" letterSpacing="0.05em">
                Completed Deals
              </Text>
              <Text fontSize="2xl" fontWeight="800" color="teal.600" _dark={{ color: 'teal.300' }} lineHeight="1.1" mt={1}>
                {stats.completedDeals}
              </Text>
              <Text fontSize="2xs" color="teal.600" _dark={{ color: 'gray.300' }} fontWeight="600" mt={1}>Successfully closed</Text>
            </Box>
            <Box p={2.5} borderRadius="lg" bg="teal.50" color="teal.600" _dark={{ bg: 'whiteAlpha.100', color: 'teal.300' }}>
              <Icon as={FiCheckCircle} boxSize={5} />
            </Box>
          </Flex>
        </Box>

        {/* Card 3: Total Commission */}
        <Box 
          bg={cardBg} 
          borderRadius="14px"
          borderWidth="1px" 
          borderColor={borderColor}
          p={3.5}
          boxShadow="0 6px 20px rgba(15, 23, 42, 0.055)"
          transition="all 0.25s ease"
          _hover={{ transform: "translateY(-3px)", boxShadow: "md", borderColor: "yellow.400" }}
          position="relative"
          overflow="hidden"
        >
          <Flex align="center" justify="space-between">
            <Box minW={0}>
              <Text fontSize="2xs" fontWeight="700" color={secondaryTextColor} textTransform="uppercase" letterSpacing="0.05em">
                Total Commission
              </Text>
              <Text fontSize="lg" fontWeight="800" color="teal.600" _dark={{ color: 'teal.300' }} lineHeight="1.2" mt={1} noOfLines={1} title={`ETB ${typeof stats.totalCommission === 'number' ? stats.totalCommission.toFixed(2) : '0.00'}`}>
                ETB {typeof stats.totalCommission === 'number' ? stats.totalCommission.toFixed(2) : '0.00'}
              </Text>
              <Text fontSize="2xs" color="gray.400" mt={1}>From closed sales</Text>
            </Box>
            <Box p={2.5} borderRadius="lg" bg="teal.50" color="teal.600" _dark={{ bg: 'whiteAlpha.100', color: 'teal.300' }} flexShrink={0} ml={2}>
              <Icon as={FiDollarSign} boxSize={5} />
            </Box>
          </Flex>
        </Box>

        {/* Card 4: Called Customers */}
        <Box 
          bg={cardBg} 
          borderRadius="14px"
          borderWidth="1px" 
          borderColor={borderColor}
          p={3.5}
          boxShadow="0 6px 20px rgba(15, 23, 42, 0.055)"
          transition="all 0.25s ease"
          _hover={{ transform: "translateY(-3px)", boxShadow: "md", borderColor: "purple.300" }}
          position="relative"
          overflow="hidden"
        >
          <Flex align="center" justify="space-between">
            <Box>
              <Text fontSize="2xs" fontWeight="700" color={secondaryTextColor} textTransform="uppercase" letterSpacing="0.05em">
                Called Customers
              </Text>
              <Text fontSize="2xl" fontWeight="800" color="teal.600" _dark={{ color: 'teal.300' }} lineHeight="1.1" mt={1}>
                {stats.calledCustomers}
              </Text>
              <Text fontSize="2xs" color="teal.600" _dark={{ color: 'gray.300' }} fontWeight="600" mt={1}>
                {stats.total > 0 ? Math.round((stats.calledCustomers / stats.total) * 100) : 0}% contacted
              </Text>
            </Box>
            <Box p={2.5} borderRadius="lg" bg="teal.50" color="teal.600" _dark={{ bg: 'whiteAlpha.100', color: 'teal.300' }}>
              <Icon as={FiPhone} boxSize={5} />
            </Box>
          </Flex>
        </Box>

        {/* Card 5: New Prospects */}
        <Box 
          bg={cardBg} 
          borderRadius="14px"
          borderWidth="1px" 
          borderColor={borderColor}
          p={3.5}
          boxShadow="0 6px 20px rgba(15, 23, 42, 0.055)"
          transition="all 0.25s ease"
          _hover={{ transform: "translateY(-3px)", boxShadow: "md", borderColor: "teal.300" }}
          position="relative"
          overflow="hidden"
        >
          <Flex align="center" justify="space-between">
            <Box>
              <Text fontSize="2xs" fontWeight="700" color={secondaryTextColor} textTransform="uppercase" letterSpacing="0.05em">
                New Prospects
              </Text>
              <Text fontSize="2xl" fontWeight="800" color="teal.600" lineHeight="1.1" mt={1}>
                {stats.new}
              </Text>
              <Text fontSize="2xs" color="teal.600" fontWeight="600" mt={1}>
                {stats.total > 0 ? Math.round((stats.new / stats.total) * 100) : 0}% pipeline share
              </Text>
            </Box>
            <Box p={2.5} borderRadius="lg" bg="teal.50" color="teal.500">
              <Icon as={FiTrendingUp} boxSize={5} />
            </Box>
          </Flex>
        </Box>
      </SimpleGrid>

      {/* Filters and Search Toolbar */}
      <Box 
        bg="transparent"
        py={1}
        mb={4}
      >
        <Flex 
          direction={{ base: 'column', lg: 'row' }} 
          gap={3} 
          align={{ base: 'stretch', lg: 'center' }}
          justify="space-between"
          flexWrap="wrap"
        >
          {/* Left: Search and Select Filters */}
          <Flex 
            wrap="wrap" 
            gap={2.5} 
            align="center" 
            flex="1" 
            minW="0"
          >
            {/* Search Input */}
            <InputGroup size="sm" maxW={{ base: '100%', sm: '280px' }}>
              <InputLeftElement pointerEvents="none">
                <SearchIcon color="gray.400" />
              </InputLeftElement>
              <Input
                placeholder="Search customers, phone, or notes..."
                value={filters.search}
                onChange={(e) => handleFilterChange('search', e.target.value)}
                borderRadius="lg"
                bg="white"
                _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
                borderColor="gray.200"
                _focus={{ borderColor: 'teal.500', boxShadow: '0 0 0 1px #319795' }}
              />
              {filters.search && (
                <InputRightElement>
                  <IconButton
                    icon={<CloseIcon boxSize={2} />}
                    size="xs"
                    variant="ghost"
                    onClick={() => handleFilterChange('search', '')}
                    aria-label="Clear search"
                  />
                </InputRightElement>
              )}
            </InputGroup>

            {/* Call Status */}
            <Select 
              size="sm"
              w={{ base: '100%', sm: '125px' }}
              borderRadius="lg"
              placeholder="Call Status"
              value={filters.callStatus}
              onChange={(e) => handleFilterChange('callStatus', e.target.value)}
              bg="white"
              _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
              borderColor="gray.200"
            >
              <option value="Called">Called</option>
              <option value="Not Called">Not Called</option>
              <option value="Busy">Busy</option>
              <option value="No Answer">No Answer</option>
              <option value="Callback">Callback</option>
              <option value="2x Called">2x Called</option>
            </Select>

            {/* Follow-up Status */}
            <Select 
              size="sm"
              w={{ base: '100%', sm: '135px' }}
              borderRadius="lg"
              placeholder="Follow-up Status"
              value={filters.followupStatus}
              onChange={(e) => handleFilterChange('followupStatus', e.target.value)}
              bg="white"
              _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
              borderColor="gray.200"
            >
              <option value="">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Completed">Completed</option>
              <option value="Scheduled">Scheduled</option>
              <option value="Cancelled">Cancelled</option>
              <option value="Not Imported">Not Imported</option>
            </Select>

            {/* Schedule */}
            <Select 
              size="sm"
              w={{ base: '100%', sm: '120px' }}
              borderRadius="lg"
              placeholder="Schedule"
              value={scheduleFilter} 
              onChange={(e) => setScheduleFilter(e.target.value)}
              bg="white"
              _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
              borderColor="gray.200"
            >
              <option value="">All Schedules</option>
              <option value="Regular">Regular</option>
              <option value="Weekend">Weekend</option>
              <option value="Night">Night</option>
              <option value="Online">Online</option>
            </Select>

            {/* Sort By */}
            <Select 
              size="sm"
              w={{ base: '100%', sm: '115px' }}
              borderRadius="lg"
              placeholder="Sort By"
              value={filters.sortBy}
              onChange={(e) => handleFilterChange('sortBy', e.target.value)}
              bg="white"
              _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
              borderColor="gray.200"
            >
              <option value="date">Date</option>
              <option value="name">Name</option>
              <option value="callStatus">Call Status</option>
              <option value="followupStatus">Status</option>
            </Select>

            {/* Date Filter Type */}
            <Select 
              size="sm"
              w={{ base: '100%', sm: '115px' }}
              borderRadius="lg"
              value={dateFilterType} 
              onChange={(e) => setDateFilterType(e.target.value)}
              bg="white"
              _dark={{ bg: 'gray.800', borderColor: 'gray.600' }}
              borderColor="gray.200"
            >
              <option value="All">All Dates</option>
              <option value="DateRange">Date Range</option>
              <option value="Day">Day</option>
              <option value="Week">Week</option>
              <option value="Year">Year</option>
            </Select>
          </Flex>

          {/* Right: Actions (Import, Export, Clear) */}
          <HStack spacing={2} justify={{ base: 'flex-start', lg: 'flex-end' }} flexShrink={0}>
            <Button
              size="sm"
              borderRadius="lg"
              leftIcon={<Icon as={FiUpload} boxSize={3.5} />}
              colorScheme="blue"
              variant="outline"
              type="button"
              onClick={() => customerImportRef.current?.click()}
              isLoading={isImportingCustomers}
              isDisabled={isImportingCustomers}
            >
              Import Excel
            </Button>
            <input
              ref={customerImportRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleImportCustomers}
              style={{ display: 'none' }}
            />

            <Menu>
              <MenuButton 
                as={Button} 
                size="sm"
                borderRadius="lg"
                colorScheme="teal" 
                leftIcon={<Icon as={FiDownload} boxSize={3.5} />} 
                type="button"
              >
                Export
              </MenuButton>
              <MenuList minW="220px" shadow="lg" borderRadius="xl">
                {Object.keys(exportColumns).map(col => (
                  <MenuItem key={col} minH="36px" closeOnSelect={false} py={1} px={3}>
                    <Checkbox isChecked={exportColumns[col]} onChange={(e) => setExportColumns(prev => ({ ...prev, [col]: e.target.checked }))} colorScheme="teal" fontSize="xs">
                      {col}
                    </Checkbox>
                  </MenuItem>
                ))}
                <Divider my={1} />
                <MenuItem closeOnSelect={false} py={1} px={3}>
                  <HStack spacing={2} w="100%">
                    <Button variant="ghost" size="xs" type="button" onClick={() => setExportColumns(Object.keys(exportColumns).reduce((acc, c) => (acc[c]=true, acc), {}))} flex="1">Select All</Button>
                    <Button variant="ghost" size="xs" type="button" onClick={() => setExportColumns(Object.keys(exportColumns).reduce((acc, c) => (acc[c]=false, acc), {}))} flex="1">Clear</Button>
                  </HStack>
                </MenuItem>
                <MenuItem closeOnSelect={false} py={1.5} px={3}>
                  <Button colorScheme="teal" size="sm" w="100%" type="button" onClick={exportVisible}>Download Excel/CSV</Button>
                </MenuItem>
              </MenuList>
            </Menu>

            {/* Quick Reset All button */}
            {(filters.search || filters.callStatus || filters.followupStatus || scheduleFilter || dateFilterType !== 'All') && (
              <Tooltip label="Reset all active filters" hasArrow>
                <IconButton
                  size="sm"
                  borderRadius="lg"
                  variant="ghost"
                  colorScheme="red"
                  icon={<Icon as={FiX} boxSize={4} />}
                  onClick={() => {
                    setFilters({ search: '', callStatus: '', followupStatus: '', sortBy: 'date' });
                    setScheduleFilter('');
                    setDateFilterType('All');
                    setStartDate('');
                    setEndDate('');
                    setWeekValue('');
                    setYearValue('');
                  }}
                  aria-label="Reset all filters"
                />
              </Tooltip>
            )}
          </HStack>
        </Flex>

        {/* Secondary Date Range Controls (Conditional) */}
        {dateFilterType !== 'All' && (
          <Flex align="center" gap={2} mt={3} pt={2.5} borderTop="1px solid" borderColor="gray.100" flexWrap="wrap">
            <Text fontSize="xs" fontWeight="600" color="gray.600">
              <Icon as={FiCalendar} mr={1} verticalAlign="middle" />
              Date Filter ({dateFilterType}):
            </Text>
            {dateFilterType === 'DateRange' && (
              <HStack spacing={2}>
                <Input type="date" size="sm" borderRadius="lg" value={startDate} onChange={(e) => setStartDate(e.target.value)} w="140px" bg="white" />
                <Text fontSize="xs" color="gray.400">to</Text>
                <Input type="date" size="sm" borderRadius="lg" value={endDate} onChange={(e) => setEndDate(e.target.value)} w="140px" bg="white" />
              </HStack>
            )}
            {dateFilterType === 'Day' && (
              <Input type="date" size="sm" borderRadius="lg" value={startDate} onChange={(e) => { setStartDate(e.target.value); setEndDate(e.target.value); }} w="140px" bg="white" />
            )}
            {dateFilterType === 'Week' && (
              <Input type="week" size="sm" borderRadius="lg" value={weekValue} onChange={(e) => setWeekValue(e.target.value)} w="150px" bg="white" />
            )}
            {dateFilterType === 'Year' && (
              <Input type="number" size="sm" borderRadius="lg" placeholder="Year" value={yearValue} onChange={(e) => setYearValue(e.target.value)} w="100px" bg="white" />
            )}
            <Button
              size="xs"
              variant="ghost"
              colorScheme="red"
              onClick={() => { setDateFilterType('All'); setStartDate(''); setEndDate(''); setWeekValue(''); setYearValue(''); }}
            >
              Clear Date Filter
            </Button>
          </Flex>
        )}
      </Box>

      {/* Main Tabs Panel */}
      <Box bg="transparent" w="100%" maxW="100%">
        <Tabs variant="unstyled" colorScheme="teal" defaultIndex={documentsOnly ? 1 : 0}>
          <TabList 
            mb={4} 
            bg="white" 
            _dark={{ bg: 'gray.800', borderColor: 'gray.700' }}
            p={1.5} 
            borderRadius="xl" 
            borderWidth="1px" 
            borderColor={borderColor} 
            boxShadow="xs"
            display="inline-flex"
            w={{ base: '100%', md: 'auto' }}
            gap={1}
            overflowX="auto"
          >
            <Tab 
              borderRadius="lg" 
              px={4} 
              py={2} 
              fontSize="sm" 
              fontWeight="600" 
              color="gray.600"
              _selected={{ bg: 'teal.500', color: 'white', shadow: 'sm' }}
              _hover={{ bg: 'gray.100', _selected: { bg: 'teal.500' } }}
              transition="all 0.2s"
              whiteSpace="nowrap"
            >
              <HStack spacing={2}>
                <Icon as={FiUsers} boxSize={3.5} />
                <Text>Customer Followups</Text>
              </HStack>
            </Tab>
            <Tab 
              borderRadius="lg" 
              px={4} 
              py={2} 
              fontSize="sm" 
              fontWeight="600" 
              color="gray.600"
              _selected={{ bg: 'teal.500', color: 'white', shadow: 'sm' }}
              _hover={{ bg: 'gray.100', _selected: { bg: 'teal.500' } }}
              transition="all 0.2s"
              whiteSpace="nowrap"
            >
              <HStack spacing={2}>
                <Icon as={FiCheckCircle} boxSize={3.5} />
                <Text>Followup Completed</Text>
                {completedCount > 0 && (
                  <Badge 
                    colorScheme="green" 
                    bg="green.100" 
                    color="green.700" 
                    borderRadius="full" 
                    px={2} 
                    py={0.5} 
                    fontSize="xs"
                    fontWeight="bold"
                  >
                    {completedCount}
                  </Badge>
                )}
              </HStack>
            </Tab>
            {!isEnisra && (
              <Tab 
                borderRadius="lg" 
                px={4} 
                py={2} 
                fontSize="sm" 
                fontWeight="600" 
                color="gray.600"
                _selected={{ bg: 'teal.500', color: 'white', shadow: 'sm' }}
                _hover={{ bg: 'gray.100', _selected: { bg: 'teal.500' } }}
                transition="all 0.2s"
                whiteSpace="nowrap"
              >
                <HStack spacing={2}>
                  <Icon as={FiLayers} boxSize={3.5} />
                  <Text>{packageTabLabel}</Text>
                </HStack>
              </Tab>
            )}
            <Tab 
              borderRadius="lg" 
              px={4} 
              py={2} 
              fontSize="sm" 
              fontWeight="600" 
              color="gray.600"
              _selected={{ bg: 'teal.500', color: 'white', shadow: 'sm' }}
              _hover={{ bg: 'gray.100', _selected: { bg: 'teal.500' } }}
              transition="all 0.2s"
              whiteSpace="nowrap"
            >
              <HStack spacing={2}>
                <Icon as={FiAlertTriangle} boxSize={3.5} />
                <Text>Missing Payment Slips</Text>
                {missingDocumentsCount > 0 && (
                  <Badge 
                    bg="red.500" 
                    color="white" 
                    borderRadius="full" 
                    px={2} 
                    py={0.5} 
                    fontSize="xs"
                    fontWeight="bold"
                  >
                    {missingDocumentsCount}
                  </Badge>
                )}
              </HStack>
            </Tab>
          </TabList>

          <TabPanels>
            <TabPanel p={0}>
              {loading ? (
                <Flex justify="center" align="center" minH="300px" bg="white" borderRadius="xl" borderWidth="1px" borderColor={borderColor}>
                  <Spinner size="xl" color="teal.500" thickness="4px" />
                </Flex>
              ) : (
                <>
                  {error && (
                    <Box bg="red.50" _dark={{ bg: 'red.900' }} p={3.5} borderRadius="xl" borderWidth="1px" borderColor="red.200" mb={4}>
                      <Flex justify="space-between" align="center" wrap="wrap" gap={2}>
                        <HStack spacing={2.5}>
                          <Icon as={FiAlertTriangle} color="red.500" boxSize={5} />
                          <Box>
                            <Text color="red.700" _dark={{ color: 'red.200' }} fontWeight="bold" fontSize="sm">
                              Server Connection Notice
                            </Text>
                            <Text color="red.600" _dark={{ color: 'red.300' }} fontSize="xs">
                              {error}
                            </Text>
                          </Box>
                        </HStack>
                        <Button
                          size="xs"
                          colorScheme="red"
                          variant="solid"
                          leftIcon={<FiRefreshCw />}
                          onClick={() => {
                            fetchCustomers();
                            loadCourses();
                          }}
                        >
                          Retry Connection
                        </Button>
                      </Flex>
                    </Box>
                  )}
                  <FollowupCustomerTable
                    customers={sortedCustomers}
                    courses={courses}
                    isEnisra={isEnisra}
                    onDelete={handleDelete}
                    onUpdate={handleUpdate}
                    onAdd={handleAdd}
                  />
                </>
              )}
            </TabPanel>
            <TabPanel p={0}>
              {loading ? (
                <Flex justify="center" align="center" minH="300px" bg="white" borderRadius="xl" borderWidth="1px" borderColor={borderColor}>
                  <Spinner size="xl" color="teal.500" thickness="4px" />
                </Flex>
              ) : (
                <>
                  {error && (
                    <Box bg="red.50" _dark={{ bg: 'red.900' }} p={3.5} borderRadius="xl" borderWidth="1px" borderColor="red.200" mb={4}>
                      <Flex justify="space-between" align="center" wrap="wrap" gap={2}>
                        <HStack spacing={2.5}>
                          <Icon as={FiAlertTriangle} color="red.500" boxSize={5} />
                          <Text color="red.600" _dark={{ color: 'red.300' }} fontSize="xs">
                            {error}
                          </Text>
                        </HStack>
                        <Button
                          size="xs"
                          colorScheme="red"
                          variant="solid"
                          leftIcon={<FiRefreshCw />}
                          onClick={() => {
                            fetchCustomers();
                            loadCourses();
                          }}
                        >
                          Retry
                        </Button>
                      </Flex>
                    </Box>
                  )}
                  <FollowupCompletedTable
                    documentsOnly={documentsOnly}
                    customers={customers}
                    courses={courses}
                    isEnisra={isEnisra}
                    onUpdate={handleUpdate}
                    onDelete={handleDelete}
                  />
                </>
              )}
            </TabPanel>
            {!isEnisra && (
              <TabPanel p={0}>
                {packageComponent || <PackageSalesTab />}
              </TabPanel>
            )}
            <TabPanel p={0}>
              {loading ? (
                <Flex justify="center" align="center" minH="300px" bg="white" borderRadius="xl" borderWidth="1px" borderColor={borderColor}>
                  <Spinner size="xl" color="teal.500" thickness="4px" />
                </Flex>
              ) : (
                <>
                  {error && (
                    <Box bg="red.50" _dark={{ bg: 'red.900' }} p={3.5} borderRadius="xl" borderWidth="1px" borderColor="red.200" mb={4}>
                      <Flex justify="space-between" align="center" wrap="wrap" gap={2}>
                        <HStack spacing={2.5}>
                          <Icon as={FiAlertTriangle} color="red.500" boxSize={5} />
                          <Text color="red.600" _dark={{ color: 'red.300' }} fontSize="xs">
                            {error}
                          </Text>
                        </HStack>
                        <Button
                          size="xs"
                          colorScheme="red"
                          variant="solid"
                          leftIcon={<FiRefreshCw />}
                          onClick={() => {
                            fetchCustomers();
                            loadCourses();
                          }}
                        >
                          Retry
                        </Button>
                      </Flex>
                    </Box>
                  )}
                  <FollowupCompletedTable
                    documentsOnly
                    customers={customers}
                    courses={courses}
                    isEnisra={isEnisra}
                    onUpdate={handleUpdate}
                    onDelete={handleDelete}
                  />
                </>
              )}
            </TabPanel>
          </TabPanels>
        </Tabs>
      </Box>
    </Box>
  );
};

export default FollowupPage;
