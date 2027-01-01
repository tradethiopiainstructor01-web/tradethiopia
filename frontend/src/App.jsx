import { Suspense } from "react";
import lazyPage from './utils/lazyPage';
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useUserStore } from "./store/user";
const Dashboard = lazyPage(() => import("./pages/Dashboard"));
const CreatePage = lazyPage(() => import("./pages/CreatePage"));
const DepartmentsPage = lazyPage(() => import("./pages/DepartmentsPage"));
const CreateQuiz = lazyPage(() => import("./pages/CreateQuiz"));
const Addresource = lazyPage(() => import("./pages/Addresource"));
const HomePage = lazyPage(() => import("./pages/HomePage"));
import WelcomePage from "./pages/WelcomePage";
import LoginPage from "./pages/LoginPage";
const CustomerFollowUpForm = lazyPage(() => import("./components/CustomerFollowForm.jsx"));
const FollowUpList = lazyPage(() => import("./components/FollowUpList"));
const SecondPage = lazyPage(() => import("./pages/SecondPage"));
const ThirdPage = lazyPage(() => import("./pages/ThirdPage"));
const FourthPage = lazyPage(() => import("./pages/FourthPage"));
const FifthPage = lazyPage(() => import("./pages/FifthPage.jsx"));
const QuizPage = lazyPage(() => import("./pages/quizPage.jsx"));
const Sdashboard = lazyPage(() => import("./pages/sales/Sdashboard.jsx"));
const Srequest = lazyPage(() => import("./pages/sales/Srequest.jsx"));
const FinanceLayout = lazyPage(() => import("./pages/sales/FinanceLayout.jsx"));
const PDFList = lazyPage(() => import('./components/PDFList'));
const InfoForm = lazyPage(() => import('./pages/InfoForm'));
const EmployeeInfoPage = lazyPage(() => import('./pages/EmployeeInfoPage'));
const DocumentUploadForm = lazyPage(() => import('./components/DocumentUploadForm'));
const DocumentList = lazyPage(() => import('./components/DocumentList'));
const Category = lazyPage(() => import('./components/category'));
const AssetCategoryPage = lazyPage(() => import("./pages/AssetCategoryPage.jsx"));
const AssetManagementPage = lazyPage(() => import("./pages/AssetManagementPage.jsx"));
const EmployeeFileUploadForm = lazyPage(() => import("./pages/EmployeeFileUploadForm"));
const TTV = lazyPage(() => import("./pages/ttv.jsx"));
const EmployeeDocumentList = lazyPage(() => import('./components/EmployeeDocument'));
const CustomerFollowup = lazyPage(() => import("./components/customer/CustomerFollowup.jsx"));
const AddCustomer = lazyPage(() => import("./components/customer/AddCustomer"));
const CDashboard = lazyPage(() => import("./components/customer/Cdashboard"));
const CustomerReport = lazyPage(() => import("./components/customer/CustomerReport"));
const CustomerFollowupReport = lazyPage(() => import("./components/customer/CustomerFollowupReport"));
const VideoList = lazyPage(() => import('./components/customer/VideoList'));
const UploadResource = lazyPage(() => import('./components/customer/UploadPage'));
const TrainingPage = lazyPage(() => import("./components/customer/TrainingPage"));
const WaitingForApproval = lazyPage(() => import("./pages/WaitingForApproval"));
const ComingSoonPage = lazyPage(() => import("./pages/ComingSoonPage"));
const AdminTrainingUpload = lazyPage(() => import("./pages/AdminTrainingUpload"));
const AdminCustomerReport = lazyPage(() => import('./components/AdminCSReport.jsx'));
const CustomerSettings = lazyPage(() => import("./components/customer/CustomerSettings"));
const CustomerUserManagement = lazyPage(() => import("./components/customer/CustomerUserManagement"));
const StudentVerificationPage = lazyPage(() => import("./pages/StudentVerificationPage"));
const ReceptionDashboard = lazyPage(() => import('./pages/ReceptionDashboard'));
const CooTwoDashboard = lazyPage(() => import("./pages/coo2/CooTwoDashboard"));
const HRTrainingPage = lazyPage(() => import('./pages/HRTrainingPage.jsx'));
const ENISRALayout = lazyPage(() => import("./components/ENSRA/ENSRALayout"));
const ENISRAEnhancedDashboard = lazyPage(() => import("./components/ENSRA/ENISRAEnhancedDashboard"));
const ENISRANoticeBoard = lazyPage(() => import("./components/ENSRA/ENSRANoticeBoard"));
const ENISRARequestEmbedded = lazyPage(() => import("./components/ENSRA/ENISRARequestEmbedded"));
const ENISRAFollowUp = lazyPage(() => import("./components/ENSRA/ENISRAFollowUp"));
import ProtectedRoute from "./routes/ProtectedRoute";
import ApprovedOnboardingRoute from "./routes/ApprovedOnboardingRoute";
import DashboardPermitRoute from "./routes/DashboardPermitRoute";
import RoleProtectedRoute from "./components/RoleProtectedRoute";
const InstructorLayout = lazyPage(() => import("./components/instructor/InstructorLayout"));
const InstructorDashboard = lazyPage(() => import("./pages/instructor/Dashboard"));
const InstructorRequest = lazyPage(() => import("./pages/instructor/Request"));
const InstructorNoticeBoard = lazyPage(() => import("./pages/instructor/NoticeBoard"));
const SalesManagerLayout = lazyPage(() => import("./components/salesmanager/Layout"));
const SalesManagerDashboard = lazyPage(() => import("./components/salesmanager/SalesManagerDashboard"));
import SalesManagerProtectedRoute from "./components/salesmanager/SalesManagerProtectedRoute";
const CustomerMessagesPage = lazyPage(() => import("./pages/CustomerMessagesPage.jsx"));
const EmployeePayrollView = lazyPage(() => import("./components/Payroll/EmployeePayrollView"));
const KPIScorecardPage = lazyPage(() => import("./pages/sales/KPIScorecardPage"));
const SalesCooKpiPage = lazyPage(() => import("./pages/sales/SalesCooKpiPage"));
const CustomerKPIPage = lazyPage(() => import("./pages/customer/CustomerKPIPage"));
const HrKpiPage = lazyPage(() => import("./pages/HrKpiPage"));
const FinanceCooKpiPage = lazyPage(() => import("./pages/finance/FinanceCooKpiPage"));

const MessagesPage = lazyPage(() => import("./pages/MessagesPage"));
const SalesMessagesPage = lazyPage(() => import("./pages/SalesMessagesPage"));
const FinanceMessagesPage = lazyPage(() => import("./pages/FinanceMessagesPage"));
const RedirectMessagesPage = lazyPage(() => import("./pages/RedirectMessagesPage"));
const RequestPage = lazyPage(() => import("./pages/RequestPage"));
const TeamRequestsPage = lazyPage(() => import("./pages/sales/TeamRequestsPage.jsx"));
const EmployeeRequestsPage = lazyPage(() => import("./pages/EmployeeRequestsPage.jsx"));
const EmployeeWarningsPage = lazyPage(() => import("./pages/EmployeeWarningsPage.jsx"));
const AttendancePage = lazyPage(() => import("./pages/AttendancePage.jsx"));
const LeaveManagementPage = lazyPage(() => import("./pages/LeaveManagementPage.jsx"));
const AppLayout = lazyPage(() => import("./components/AppLayout"));
import ErrorBoundary from "./components/ErrorBoundary";
import PageLoader from "./components/PageLoader";
import DesktopBridge from "./desktop/DesktopBridge";
import { FloatingRefresh } from "./desktop/RefreshButton";
import DesktopInstallPrompt from "./desktop/DesktopInstallPrompt";
import DesktopAppPage from "./desktop/DesktopAppPage";
import AlertReceivedPage from "./alertCheck/AlertReceivedPage";
const UpdatesPage = lazyPage(() => import("./updates/UpdatesPage"));
import OfflineCenter from "./offline/OfflineCenter";
import AssistantRoot from "./assistant/AssistantRoot";
import UpdateWatcher from "./components/UpdateWatcher";
const AssistantPage = lazyPage(() => import("./assistant/AssistantPage"));
const SupervisorLayout = lazyPage(() => import("./pages/supervisor/SupervisorLayout.jsx"));
const SupervisorDashboardPage = lazyPage(() => import("./pages/supervisor/SupervisorDashboardPage.jsx"));
const SupervisorAccountPage = lazyPage(() => import("./pages/supervisor/SupervisorAccountPage.jsx"));

const CandidatePoolPage = lazyPage(() => import('./pages/CandidatePoolPage.jsx'));
const AwardsPage = lazyPage(() => import('./pages/AwardsPage.jsx'));
const StudentRegistrationPage = lazyPage(() => import('./components/customer/StudentRegistrationPage.jsx'));
const CSManagerTaskMonitor = lazyPage(() => import("./components/customer/CSManagerTaskMonitor"));
const FinanceERPPage = lazyPage(() => import("./pages/sales/FinanceERPPage.jsx"));
const FinanceDashboardPage = lazyPage(() => import("./pages/sales/FinanceDashboardPage.jsx"));
const FinanceReportsPage = lazyPage(() => import("./pages/sales/FinanceReportsPage.jsx"));
const FinanceSalesFollowupPage = lazyPage(() => import("./pages/finance/FinanceSalesFollowupPage.jsx"));
const InventoryPage = lazyPage(() => import("./pages/sales/InventoryPage.jsx"));
const OrdersPage = lazyPage(() => import("./pages/sales/OrdersPage.jsx"));
const FinanceDemandsPage = lazyPage(() => import("./components/finance/DemandsPage.jsx"));
const FinancePaymentsPage = lazyPage(() => import("./components/finance/PaymentsPage.jsx"));
const PricingPage = lazyPage(() => import("./pages/sales/PricingPage.jsx"));
const RevenuePage = lazyPage(() => import("./pages/sales/RevenuePage.jsx"));
const PurchasePage = lazyPage(() => import("./pages/sales/PurchasePage.jsx"));
const CostManagementPage = lazyPage(() => import("./pages/sales/CostManagementPage.jsx"));
const FinancePayrollPage = lazyPage(() => import("./pages/sales/FinancePayrollPage.jsx"));
const CommissionApprovalPage = lazyPage(() => import("./pages/sales/CommissionApprovalPage.jsx"));
const FinanceFormsPage = lazyPage(() => import("./pages/sales/FinanceFormsPage.jsx"));
const B2BDashboard = lazyPage(() => import("./pages/B2BDashboard"));
const DepartmentReportPage = lazyPage(() => import("./pages/DepartmentReportPage"));
const CooOrdersPage = lazyPage(() => import("./pages/CooOrdersPage"));
const COODashboard = lazyPage(() => import("./pages/COODashboard"));
const TradexTVDashboard = lazyPage(() => import("./pages/TradexTVDashboard"));
const ITDashboard = lazyPage(() => import("./pages/it/ITDashboard"));
const SocialMediaDashboardPage = lazyPage(() => import("./pages/socialmedia/SocialMediaDashboardPage"));
const TessbinAdminDashboard = lazyPage(() => import("./pages/TessbinAdminDashboard"));
const ChatPage = lazyPage(() => import("./pages/ChatPage.jsx"));
const PayrollPage = lazyPage(() => import("./components/Payroll/PayrollPage"));
const AllSalesPage = lazyPage(() => import("./components/salesmanager/AllSalesPage"));
const EcommerceSalesDataPage = lazyPage(() => import("./components/salesmanager/EcommerceSalesDataPage"));
const EcommerceImportsPage = lazyPage(() => import("./components/salesmanager/EcommerceImportsPage"));
const SalesActivityLogPage = lazyPage(() => import("./components/salesmanager/SalesActivityLogPage"));
const SalesRemovalsPage = lazyPage(() => import("./components/salesmanager/SalesRemovalsPage"));
const PerformancePage = lazyPage(() => import("./components/salesmanager/PerformancePage"));
const TeamManagementPage = lazyPage(() => import("./components/salesmanager/TeamManagementPage"));
const TaskManagementPage = lazyPage(() => import("./components/salesmanager/TaskManagementPage"));
const ReportsPage = lazyPage(() => import("./components/salesmanager/ReportsPage"));
const CalendarPage = lazyPage(() => import("./components/salesmanager/CalendarPage"));
const SettingsPage = lazyPage(() => import("./components/salesmanager/SettingsPage"));
const ContentTrackerReport = lazyPage(() => import("./components/salesmanager/ContentTrackerReport"));
const CourseManagerPage = lazyPage(() => import("./components/salesmanager/CourseManagerPage"));
const HRProfilePage = lazyPage(() => import("./pages/HRProfilePage.jsx"));

const IT_ALLOWED_ROLES = [
  "admin",
  "it",
  "itadmin",
  "itmanager",
  "itteamleader",
  "itleader",
  "itstaff",
  "itofficer",
  "it team leader",
  "it staff",
  "it manager",
  "coo",
  "ceo",
  "hr",
];

function LayoutWrapper({ children }) {
  const location = useLocation();
  const currentUser = useUserStore((state) => state.currentUser);
  const normalizedRole = (currentUser?.role || currentUser?.normalizedRole || '')
    .toString()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const isHrOrAdmin = ['admin', 'hr', 'coo', 'ceo'].includes(normalizedRole);

  const noNavSidebarRoutes = [
    "/", "/login", "/desktop-app", "/alert-received", "/updates", "/secondpage", "/employee-info",
    ...(isHrOrAdmin ? [] : ["/employee-file-upload"]),
    "/thirdpage", "/ttv", "/fourthpage", "/fifthpage", "/exam", "/sdashboard", "/sales", "/sales/dashboard", "/finance-dashboard", "/finance-dashboard/reports", "/finance-dashboard/sales-followup",
    "/finance-dashboard/inventory", "/finance-dashboard/orders", "/finance-dashboard/pricing", "/finance-dashboard/revenue", "/finance-dashboard/purchase",
    "/finance/messages", "/finance/team-requests", "/finance/demands", "/finance/payments", "/finance/inventory", "/finance/orders",
    "/addcustomer", "/resource", "/videolist", "/uploadpage", "/my-payroll",
    "/cdashboard", "/waitingforapproval", "/training", "/comingsoonpage", "/customerreport", "/followup-report", "/customerfollowup", "/b2b-dashboard",
    "/coo-dashboard", "/ceo-dashboard", "/coo", "/coo2", "/2-coo", "/coo-2", "/2coo", "/coo-v2", "/coo2-dashboard", "/coo2/dashboard", "/tradextv-dashboard", "/customer-settings", "/customer-user-management", "/customer/student-registration", "/customer/manager-tasks", "/customer-manager-tasks", "/admincustomerreport", "/it", "/salesmanager", "/social-media", "/requests", "/finance-dashboard/payroll", "/finance-dashboard/commission-approval", "/finance-dashboard/forms", "/supervisor", "/supervisor/account", "/finance/requests", "/reception-dashboard",
    "/tessbin-dashboard", "/tessbin", "/verify", "/verify-student", "/tessbin/verify", "/enisra", "/enisra-dashboard"
  ].map((path) => path.toLowerCase());

  const normalizedPath = location.pathname.toLowerCase();
  const showNavAndSidebar = !noNavSidebarRoutes.some((route) => {
    if (route === "/") {
      return normalizedPath === "/";
    }
    return normalizedPath === route || normalizedPath.startsWith(`${route}/`);
  });

  if (showNavAndSidebar) {
    return <AppLayout>{children}</AppLayout>;
  }
  return children;
}

function App() {

  return (
    <Suspense fallback={<PageLoader />}>
    <DesktopBridge />
    <AssistantRoot />
    <UpdateWatcher />
    <FloatingRefresh />
    <DesktopInstallPrompt />
    <OfflineCenter />
    <Routes>
      <Route path="/" element={<WelcomePage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/desktop-app" element={<DesktopAppPage />} />
      <Route path="/alert-check" element={<Navigate to="/it?tab=alert-check" replace />} />
      <Route path="/alert-received/:id" element={<ProtectedRoute><AlertReceivedPage /></ProtectedRoute>} />
      <Route path="/updates" element={<UpdatesPage />} />
      <Route path="/InfoForm" element={<InfoForm />} />
      <Route path="/secondpage" element={<ApprovedOnboardingRoute><SecondPage /></ApprovedOnboardingRoute>} />
      <Route path="/thirdpage" element={<ThirdPage />} />
      <Route path="/fourthpage" element={<FourthPage />} />
      <Route path="/fifthpage" element={<FifthPage />} />
      <Route path="/exam" element={<QuizPage />} />
      <Route path="/WaitingForApproval" element={<WaitingForApproval />} />
      <Route path="/sdashboard" element={<DashboardPermitRoute><Sdashboard /></DashboardPermitRoute>} />
      <Route path="/sales" element={<DashboardPermitRoute><Sdashboard /></DashboardPermitRoute>} />
      <Route path="/sales/dashboard" element={<DashboardPermitRoute><Sdashboard /></DashboardPermitRoute>} />
      <Route path="/srequest" element={<DashboardPermitRoute><Srequest /></DashboardPermitRoute>} />
      <Route path="/finance-dashboard" element={<DashboardPermitRoute><FinanceLayout><FinanceDashboardPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/erp" element={<DashboardPermitRoute><FinanceLayout><FinanceERPPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/accounting" element={<DashboardPermitRoute><FinanceLayout><FinanceERPPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/sales-finance" element={<DashboardPermitRoute><FinanceLayout><FinanceERPPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/purchase-finance" element={<DashboardPermitRoute><FinanceLayout><FinanceERPPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/bank-cash" element={<DashboardPermitRoute><FinanceLayout><FinanceERPPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/expenses" element={<DashboardPermitRoute><FinanceLayout><FinanceERPPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/tax" element={<DashboardPermitRoute><FinanceLayout><FinanceERPPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/settings" element={<DashboardPermitRoute><FinanceLayout><FinanceERPPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/reports" element={<DashboardPermitRoute><FinanceLayout><FinanceReportsPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/sales-followup" element={<DashboardPermitRoute><FinanceLayout><FinanceSalesFollowupPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/coo-kpis" element={<DashboardPermitRoute><FinanceLayout><FinanceCooKpiPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance/coo-kpis" element={<Navigate to="/finance-dashboard/coo-kpis" replace />} />
      <Route path="/finance-dashboard/inventory" element={<DashboardPermitRoute><FinanceLayout><InventoryPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/orders" element={<DashboardPermitRoute><FinanceLayout><OrdersPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/demands" element={<DashboardPermitRoute><FinanceLayout><FinanceDemandsPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/payments" element={<DashboardPermitRoute><FinanceLayout><FinancePaymentsPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/pricing" element={<DashboardPermitRoute><FinanceLayout><PricingPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/create-course" element={<DashboardPermitRoute><FinanceLayout><PricingPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/revenue" element={<DashboardPermitRoute><FinanceLayout><RevenuePage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/purchase" element={<DashboardPermitRoute><FinanceLayout><PurchasePage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/costs" element={<DashboardPermitRoute><FinanceLayout><CostManagementPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/payroll" element={<DashboardPermitRoute><FinanceLayout><FinancePayrollPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/commission-approval" element={<DashboardPermitRoute><FinanceLayout><CommissionApprovalPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance-dashboard/forms" element={<DashboardPermitRoute><FinanceLayout><FinanceFormsPage /></FinanceLayout></DashboardPermitRoute>} />
      <Route path="/finance/inventory" element={<Navigate to="/finance-dashboard/inventory" replace />} />
      <Route path="/finance/orders" element={<Navigate to="/finance-dashboard/orders" replace />} />
      <Route path="/finance/demands" element={<Navigate to="/finance-dashboard/demands" replace />} />
      <Route path="/finance/payments" element={<Navigate to="/finance-dashboard/payments" replace />} />
      <Route path="/finance/team-requests" element={<FinanceLayout><TeamRequestsPage /></FinanceLayout>} />
      <Route
        path="/finance/messages"
        element={
          <FinanceLayout>
            <FinanceMessagesPage embedded />
          </FinanceLayout>
        }
      />
      <Route path="/resource" element={<Navigate to="/resources" replace />} />
      <Route path="/employee-info" element={<ProtectedRoute><EmployeeInfoPage /></ProtectedRoute>} />
      <Route path="/employee-file-upload" element={<ProtectedRoute><LayoutWrapper><EmployeeFileUploadForm /></LayoutWrapper></ProtectedRoute>} />
      <Route
        path="/departments"
        element={
          <RoleProtectedRoute allowedRoles={["hr", "admin", "coo", "ceo"]}>
            <LayoutWrapper><DepartmentsPage /></LayoutWrapper>
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/users"
        element={
          <RoleProtectedRoute allowedRoles={["hr", "admin"]}>
            <LayoutWrapper><HomePage /></LayoutWrapper>
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/attendance"
        element={
          <RoleProtectedRoute allowedRoles={["hr", "admin"]}>
            <LayoutWrapper><AttendancePage /></LayoutWrapper>
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/hr-kpi"
        element={
          <RoleProtectedRoute allowedRoles={["hr", "admin", "coo"]}>
            <LayoutWrapper><HrKpiPage /></LayoutWrapper>
          </RoleProtectedRoute>
        }
      />
      <Route path="/dashboard" element={<LayoutWrapper><Dashboard /></LayoutWrapper>} />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <LayoutWrapper><HRProfilePage /></LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route path="/course" element={<LayoutWrapper><AdminTrainingUpload /></LayoutWrapper>} />
      <Route path="/hr-training" element={<LayoutWrapper><HRTrainingPage /></LayoutWrapper>} />
      <Route path="/candidate-pool" element={<LayoutWrapper><CandidatePoolPage /></LayoutWrapper>} />
      <Route
        path="/awards"
        element={
          <RoleProtectedRoute allowedRoles={["hr", "admin", "coo"]}>
            <LayoutWrapper><AwardsPage /></LayoutWrapper>
          </RoleProtectedRoute>
        }
      />
      <Route path="/documentupload" element={<DocumentUploadForm />} />
      <Route path="/category" element={<LayoutWrapper><Category /></LayoutWrapper>} />
      <Route path="/documentlist" element={<LayoutWrapper><DocumentList /></LayoutWrapper>} />
      <Route path="/EmployeeDocument" element={<LayoutWrapper><EmployeeDocumentList /></LayoutWrapper>} />
      <Route path="/documentlist/:id" element={<LayoutWrapper><DocumentList /></LayoutWrapper>} />
      <Route path="/create" element={<LayoutWrapper><CreatePage /></LayoutWrapper>} />
      <Route path="/quiz" element={<LayoutWrapper><CreateQuiz /></LayoutWrapper>} />
      <Route path="/resources" element={<LayoutWrapper><PDFList /></LayoutWrapper>} />
      <Route path="/Addresource" element={<LayoutWrapper><Addresource /></LayoutWrapper>} />
      <Route
        path="/FollowUpList"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <FollowUpList />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route
        path="/CustomerFollowUpForm"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <CustomerFollowUpForm />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route path="/assetcategory" element={<LayoutWrapper><AssetCategoryPage /></LayoutWrapper>} />
      <Route path="/assets" element={<LayoutWrapper><AssetManagementPage /></LayoutWrapper>} />
      <Route path="/ttv" element={<TTV />} />
      <Route path="/PDF" element={<LayoutWrapper><PDFList /></LayoutWrapper>} />
      <Route
        path="/CustomerFollowup"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <CustomerFollowup />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route
        path="/customerfollowup"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <CustomerFollowup />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route
        path="/AddCustomer"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <AddCustomer />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route
        path="/addcustomer"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <AddCustomer />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route
        path="/VideoList"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <VideoList />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route
        path="/videolist"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <VideoList />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route
        path="/UploadPage"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <UploadResource />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route
        path="/uploadpage"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <UploadResource />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route
        path="/Cdashboard"
        element={
          <DashboardPermitRoute>
            <CDashboard />
          </DashboardPermitRoute>
        }
      />
      <Route
        path="/cdashboard"
        element={
          <DashboardPermitRoute>
            <CDashboard />
          </DashboardPermitRoute>
        }
      />
      <Route
        path="/cdashboard"
        element={
          <ProtectedRoute>
            <CDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/CustomerReport"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <CustomerReport />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route
        path="/customerreport"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <CustomerReport />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route
        path="/followup-report"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <CustomerFollowupReport />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route
        path="/training"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <TrainingPage />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route path="/ComingSoonPage" element={<ComingSoonPage />} />
      <Route
        path="/admin-training-upload"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <AdminTrainingUpload />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route
        path="/adminCustomerReport"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <AdminCustomerReport />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admincustomerreport"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <AdminCustomerReport />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route path="/b2b-dashboard" element={<DashboardPermitRoute><B2BDashboard /></DashboardPermitRoute>} />
      <Route path="/department-report" element={<ProtectedRoute><DepartmentReportPage /></ProtectedRoute>} />
      <Route path="/coo-orders" element={<ProtectedRoute><CooOrdersPage /></ProtectedRoute>} />
      {/* COO, CEO and admin open the full COO dashboard; the 2 COO Hub keeps its own addresses. */}
      {['/coo-dashboard', '/ceo-dashboard', '/coo-legacy'].map((path) => (
        <Route
          key={path}
          path={path}
          element={<RoleProtectedRoute allowedRoles={['coo', 'ceo', 'admin']}><COODashboard /></RoleProtectedRoute>}
        />
      ))}
      {['/coo', '/coo/dashboard', '/2-coo', '/coo-2', '/coo2', '/2coo', '/coo-v2', '/coo2-dashboard', '/coo2/dashboard'].map((path) => (
        <Route
          key={path}
          path={path}
          element={<DashboardPermitRoute><CooTwoDashboard /></DashboardPermitRoute>}
        />
      ))}
      <Route path="/tradextv-dashboard" element={<DashboardPermitRoute><TradexTVDashboard /></DashboardPermitRoute>} />
      <Route path="/reception-dashboard" element={<DashboardPermitRoute><LayoutWrapper><ReceptionDashboard /></LayoutWrapper></DashboardPermitRoute>} />
      <Route
        path="/customer-settings"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <CustomerSettings />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route
        path="/tessbin-dashboard"
        element={
          <RoleProtectedRoute allowedRoles={["tessbinadmin", "tessbin", "tessbin_admin", "admin"]}>
            <TessbinAdminDashboard />
          </RoleProtectedRoute>
        }
      />
      <Route path="/tessbin" element={<Navigate to="/tessbin-dashboard" replace />} />
      {/* Public Student Verification Routes */}
      <Route path="/verify/student/:id" element={<StudentVerificationPage />} />
      <Route path="/verify-student/:id" element={<StudentVerificationPage />} />
      <Route path="/verify/:id" element={<StudentVerificationPage />} />
      <Route path="/tessbin/verify/:id" element={<StudentVerificationPage />} />
      <Route
        path="/customer-user-management"
        element={
          <ProtectedRoute>
            <CustomerUserManagement />
          </ProtectedRoute>
        }
      />
      <Route
        path="/customer/student-registration"
        element={
          <ProtectedRoute>
            <ErrorBoundary>
              <StudentRegistrationPage />
            </ErrorBoundary>
          </ProtectedRoute>
        }
      />
      <Route
        path="/customer/manager-tasks"
        element={
          <ProtectedRoute>
            <CSManagerTaskMonitor />
          </ProtectedRoute>
        }
      />
      <Route
        path="/customer-manager-tasks"
        element={
          <ProtectedRoute>
            <CSManagerTaskMonitor />
          </ProtectedRoute>
        }
      />
      <Route
        path="/social-media"
        element={
          <RoleProtectedRoute allowedRoles={["socialmediamanager", "socialmedia"]}>
            <DashboardPermitRoute>
              <LayoutWrapper>
                <SocialMediaDashboardPage />
              </LayoutWrapper>
            </DashboardPermitRoute>
          </RoleProtectedRoute>
        }
      />
      <Route path="/requests" element={<LayoutWrapper><RequestPage /></LayoutWrapper>} />
      <Route path="/assistant" element={<ProtectedRoute><AssistantPage /></ProtectedRoute>} />
      {/* Settings now live in the IT Workspace, beside the other IT sections. */}
      <Route path="/assistant/settings" element={<Navigate to="/it?tab=ai-settings" replace />} />
      <Route
        path="/leave-management"
        element={
          <RoleProtectedRoute allowedRoles={["hr", "admin"]}>
            <LayoutWrapper><LeaveManagementPage /></LayoutWrapper>
          </RoleProtectedRoute>
        }
      />
      <Route path="/employee-requests" element={<LayoutWrapper><EmployeeRequestsPage /></LayoutWrapper>} />
      <Route
        path="/warnings"
        element={
          <RoleProtectedRoute allowedRoles={["hr", "admin"]}>
            <LayoutWrapper><EmployeeWarningsPage mode="hr" /></LayoutWrapper>
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/my-warnings"
        element={
          <ProtectedRoute>
            <EmployeeWarningsPage mode="employee" />
          </ProtectedRoute>
        }
      />
      <Route
        path="/chat"
        element={
          <ProtectedRoute>
            <LayoutWrapper>
              <ChatPage />
            </LayoutWrapper>
          </ProtectedRoute>
        }
      />
      <Route path="/sales/chat" element={<Navigate to="/chat" replace />} />
      <Route path="/finance/chat" element={<Navigate to="/chat" replace />} />
      <Route path="/customer/chat" element={<Navigate to="/chat" replace />} />
      <Route path="/salesmanager/chat" element={<Navigate to="/chat" replace />} />
      <Route path="/supervisor/chat" element={<Navigate to="/chat" replace />} />
      <Route path="/finance/requests" element={<FinanceLayout><RequestPage /></FinanceLayout>} />
      <Route
        path="/it"
        element={
          <RoleProtectedRoute allowedRoles={IT_ALLOWED_ROLES}>
            <DashboardPermitRoute>
              <ErrorBoundary>
                <ITDashboard />
              </ErrorBoundary>
            </DashboardPermitRoute>
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/instructor"
        element={
          <RoleProtectedRoute allowedRoles={["instructor"]}>
            <DashboardPermitRoute>
              <InstructorLayout />
            </DashboardPermitRoute>
          </RoleProtectedRoute>
        }
      >
        <Route index element={<InstructorDashboard />} />
        <Route path="dashboard" element={<InstructorDashboard />} />
        <Route path="request" element={<InstructorRequest />} />
        <Route path="notice-board" element={<InstructorNoticeBoard />} />
      </Route>

      {/* ENISRA section */}
      <Route path="/enisra" element={<DashboardPermitRoute><ENISRALayout /></DashboardPermitRoute>} />
      <Route path="/enisra/*" element={<DashboardPermitRoute><ENISRALayout /></DashboardPermitRoute>} />
      <Route path="/enisra-dashboard" element={<DashboardPermitRoute><ENISRALayout /></DashboardPermitRoute>} />
      <Route path="/payroll" element={<LayoutWrapper><PayrollPage /></LayoutWrapper>} />
      <Route path="/payroll/*" element={<LayoutWrapper><PayrollPage /></LayoutWrapper>} />
      <Route path="/my-payroll" element={<EmployeePayrollView />} />
      <Route path="/messages" element={<RedirectMessagesPage />} />
      <Route path="/sales/messages" element={<SalesMessagesPage />} />
      <Route path="/customer/messages" element={<CustomerMessagesPage />} />
      <Route path="/customer/kpi" element={<CustomerKPIPage />} />
      <Route path="/supervisor" element={<DashboardPermitRoute><SupervisorLayout /></DashboardPermitRoute>}>
        <Route index element={<SupervisorDashboardPage />} />
        <Route path="requests" element={<TeamRequestsPage />} />
        <Route path="employee-requests" element={<EmployeeRequestsPage />} />
        <Route path="notice-board" element={<FinanceMessagesPage embedded />} />
        <Route path="revenue-expense" element={<RevenuePage />} />
      </Route>
      <Route path="/supervisor/account" element={<SupervisorAccountPage />} />
      <Route
        path="/salesmanager/*"
        element={
          <SalesManagerProtectedRoute>
            <SalesManagerLayout />
          </SalesManagerProtectedRoute>
        }
      >
        <Route index element={<SalesManagerDashboard />} />
        <Route path="dashboard" element={<SalesManagerDashboard />} />
        <Route path="employee-requests" element={<EmployeeRequestsPage />} />
        <Route path="course" element={<CourseManagerPage />} />
        <Route path="all-sales" element={<AllSalesPage />} />
        <Route path="ecommerce-data" element={<EcommerceSalesDataPage />} />
        <Route path="ecommerce-imports" element={<EcommerceImportsPage />} />
        <Route path="activity-log" element={<SalesActivityLogPage />} />
        <Route path="removed" element={<SalesRemovalsPage />} />
        <Route path="performance" element={<PerformancePage />} />
        <Route path="kpi" element={<KPIScorecardPage />} />
        <Route path="coo-kpi" element={<SalesCooKpiPage />} />
        <Route path="team" element={<TeamManagementPage />} />
        <Route path="tasks" element={<TaskManagementPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="it-report" element={<ReportsPage />} />
        <Route path="content-tracker-report" element={<ContentTrackerReport />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="messages" element={<MessagesPage />} />
        <Route path="trainings" element={<TrainingPage />} />
      </Route>
    </Routes>
    </Suspense>
  );
}

export default App;
