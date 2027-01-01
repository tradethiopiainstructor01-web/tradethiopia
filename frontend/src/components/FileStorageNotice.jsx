import { Box, Icon, Text, VStack } from '@chakra-ui/react';
import { FiAlertCircle } from 'react-icons/fi';

// Shown in place of a document when the file store is not serving files.
const FileStorageNotice = ({ reason, ...props }) => (
  <VStack h="100%" justify="center" spacing={3} p={8} textAlign="center" bg="orange.50" {...props}>
    <Icon as={FiAlertCircle} boxSize={10} color="orange.400" />
    <Text fontWeight="700" fontSize="lg" color="gray.800">Files can’t be opened right now</Text>
    <Text fontSize="sm" color="gray.600" maxW="420px">
      {reason === 'billing'
        ? 'The company’s file storage service is on hold because of a billing issue. Your documents are not lost — they will open again as soon as it is sorted out.'
        : 'The company’s file storage service is not available at the moment. Your documents are not lost — please try again later.'}
    </Text>
    <Box fontSize="xs" color="gray.500">Please let IT know if this continues.</Box>
  </VStack>
);

export default FileStorageNotice;
