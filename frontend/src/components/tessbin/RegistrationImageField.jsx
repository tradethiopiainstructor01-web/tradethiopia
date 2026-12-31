import { Box, Button, FormLabel, HStack, Image, Input, Text } from '@chakra-ui/react';
import { FiClipboard, FiUpload } from 'react-icons/fi';
import useCocReceipt from './useCocReceipt';
import shrinkImage from '../../utils/shrinkImage';

// One picture: choose a file, use "Paste", or click the box and press Ctrl+V.
export default function RegistrationImageField({ label, value, onChange, disabled }) {
  const { reading, upload, pasteReceipt, pasteFromClipboard } = useCocReceipt({
    disabled,
    onLoaded: async (data) => onChange(await shrinkImage(data)),
  });
  const locked = disabled || reading;
  return (
    <Box tabIndex={0} onPaste={pasteReceipt} borderWidth="1px" borderStyle="dashed" borderRadius="lg" p={3} _focusWithin={{ borderColor: 'teal.400' }} _focus={{ outline: 'none', borderColor: 'teal.400' }}>
      <FormLabel as="p" fontSize="sm" mb={2}>{label}</FormLabel>
      {value && <Image src={value} alt={label} maxH="140px" mb={2} objectFit="contain" />}
      <HStack spacing={2} wrap="wrap">
        <Button as="label" size="xs" leftIcon={<FiUpload />} isDisabled={locked} isLoading={reading} cursor="pointer">
          {value ? 'Change' : 'Upload'}
          <Input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} isDisabled={locked} display="none" />
        </Button>
        <Button size="xs" variant="outline" leftIcon={<FiClipboard />} isDisabled={locked} onClick={pasteFromClipboard}>Paste</Button>
        {value && <Button size="xs" variant="outline" colorScheme="red" isDisabled={locked} onClick={() => onChange('')}>Remove</Button>}
      </HStack>
      {!value && <Text fontSize="xs" color="gray.500" mt={2}>Upload, or click here and press Ctrl+V.</Text>}
    </Box>
  );
}
