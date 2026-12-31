import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ChakraProvider, extendTheme } from '@chakra-ui/react'
import NotificationToast from './components/NotificationToast'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import { startOfflineSupport } from './offline/savedData'
import { startErrorReporting } from './utils/errorReporter'

// Page files that fail to load are retried once by utils/lazyPage.js.
window.addEventListener('load', () => setTimeout(() => sessionStorage.removeItem('te-reloaded-after-deploy'), 10000))

const theme = extendTheme({
  fonts: {
    heading: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    body: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },
  radii: {
    sm: '8px',
    md: '12px',
    lg: '16px',
    xl: '20px',
    '2xl': '24px',
    '3xl': '32px',
    full: '9999px',
  },
  config: {
    initialColorMode: 'light',
    useSystemColorMode: false,
  },
  styles: {
    global: (props) => ({
      body: {
        bg: props.colorMode === 'dark' ? '#0f172a' : '#f8fafc',
        color: props.colorMode === 'dark' ? '#e2e8f0' : '#0f172a',
        transition: 'background-color 0.2s ease',
      },
    }),
  },
  components: {
    Button: {
      baseStyle: {
        fontWeight: '600',
        borderRadius: '12px',
        transition: 'all 0.2s ease',
      },
    },
    Input: {
      baseStyle: {
        field: {
          borderRadius: '12px',
        },
      },
    },
    Select: {
      baseStyle: {
        field: {
          borderRadius: '12px',
        },
      },
    },
    Drawer: {
      baseStyle: {
        dialog: {
          borderLeftRadius: '2xl',
        },
      },
    },
  },
});

startOfflineSupport();
startErrorReporting();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ChakraProvider theme={theme} toastOptions={{
        defaultOptions: {
          position: 'bottom-right',
          duration: 6000,
          isClosable: true,
          render: (props) => <NotificationToast {...props} />
        }
      }}>
         <App />
      </ChakraProvider>
    </BrowserRouter>
  </StrictMode>,
);