import { Button, FormControl, FormLabel, Image, Input, Select, Text } from '@chakra-ui/react';
import { FiClipboard } from 'react-icons/fi';
import ETHIOPIAN_BANKS from '../../utils/ethiopianBanks';

// COC status, bank and receipt inputs. `receipt` comes from useCocReceipt.
export default function CocPaymentFields({ form, setForm, receipt, disabled }) {
  const { reading, upload, pasteFromClipboard } = receipt;
  return (
    <>
      <FormControl><FormLabel>COC payment status</FormLabel><Select value={form.cocPaymentStatus} isDisabled={disabled} onChange={(event) => setForm({ ...form, cocPaymentStatus: event.target.value })}><option value="Unpaid">Unpaid</option><option value="Paid">Paid</option></Select></FormControl>
      <FormControl><FormLabel>COC payment bank</FormLabel><Select value={form.cocPaymentBank} isDisabled={disabled} onChange={(event) => setForm({ ...form, cocPaymentBank: event.target.value })}><option value="">Select bank</option>{ETHIOPIAN_BANKS.map((bank) => <option key={bank} value={bank}>{bank}</option>)}{form.cocPaymentBank && !ETHIOPIAN_BANKS.includes(form.cocPaymentBank) && <option value={form.cocPaymentBank}>{form.cocPaymentBank}</option>}</Select></FormControl>
      <FormControl><FormLabel>COC payment receipt</FormLabel><Input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} isDisabled={disabled || reading} p={1} /><Button mt={2} size="sm" variant="outline" leftIcon={<FiClipboard />} onClick={pasteFromClipboard} isDisabled={disabled || reading}>Paste image</Button><Text fontSize="xs" mt={1}>Choose a file, or copy the image and press Ctrl+V. One JPEG, PNG or WEBP image, up to 5 MB.</Text></FormControl>
      {reading && <Text>Reading receipt...</Text>}
      {form.cocPaymentScreenshot && <><Image src={form.cocPaymentScreenshot} alt="COC payment receipt" maxH="240px" objectFit="contain" /><Button variant="outline" colorScheme="red" size="sm" isDisabled={disabled || reading} onClick={() => setForm({ ...form, cocPaymentScreenshot: '' })}>Remove receipt</Button></>}
    </>
  );
}
