import { useState } from 'react';
import { useToast } from '@chakra-ui/react';

// Reads a receipt or document image from a chosen file, Ctrl+V or the "Paste image" button.
export default function useCocReceipt({ onLoaded, disabled }) {
  const [reading, setReading] = useState(false);
  const toast = useToast();
  const showError = (description) => toast({ title: 'Receipt not added', description, status: 'error', duration: 4000, isClosable: true });
  const loadReceipt = async (file) => {
    if (!file || disabled || reading) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
      showError('Choose a JPEG, PNG or WEBP receipt up to 5 MB.');
      return;
    }
    setReading(true);
    try {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read the receipt. Please try again.'));
        reader.readAsDataURL(file);
      });
      await onLoaded(data);
    } catch (error) { showError(error.message); }
    finally { setReading(false); }
  };
  const upload = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    loadReceipt(file);
  };
  // Ctrl+V anywhere in the window; pasted text is left alone.
  const pasteReceipt = (event) => {
    const image = [...(event.clipboardData?.files || [])].find((file) => file.type.startsWith('image/'));
    if (!image) return;
    event.preventDefault();
    loadReceipt(image);
  };
  const pasteFromClipboard = async () => {
    let image;
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((value) => value.startsWith('image/'));
        if (type) { image = await item.getType(type); break; }
      }
    } catch {
      toast({ title: 'Press Ctrl+V to paste', description: 'The browser blocked the button. Press Ctrl+V in this window instead.', status: 'info', duration: 4000, isClosable: true });
      return;
    }
    if (image) loadReceipt(image);
    else toast({ title: 'No image to paste', description: 'Copy the receipt image first, then paste it here.', status: 'warning', duration: 4000, isClosable: true });
  };
  return { reading, upload, pasteReceipt, pasteFromClipboard };
}
