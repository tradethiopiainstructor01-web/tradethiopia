// "Check for updates" for the profile menus: opens the About & updates page.
import { Badge, MenuItem } from '@chakra-ui/react';
import { FiRefreshCw } from 'react-icons/fi';
import { Link as RouterLink } from 'react-router-dom';
import { useUpdateStore } from './portalUpdate';

export default function CheckUpdatesMenuItem({ iconSize, ...props }) {
  const ready = useUpdateStore((s) => s.ready);
  return (
    <MenuItem as={RouterLink} to="/updates" icon={<FiRefreshCw size={iconSize} />} {...props}>
      Check for updates
      {ready && <Badge ml={2} colorScheme="green" fontSize="9px" variant="solid">New</Badge>}
    </MenuItem>
  );
}
