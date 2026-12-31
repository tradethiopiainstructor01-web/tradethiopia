// The calmest login background: navy with a soft gold light. Nothing moves and nothing is downloaded.
import { Box } from '@chakra-ui/react';

export default function ClassicBackdrop() {
  return (
    <Box aria-hidden="true" position="absolute" inset={0}
      bg="radial-gradient(900px 620px at 18% 24%, rgba(217,160,37,0.20), transparent 70%), radial-gradient(1100px 760px at 88% 92%, rgba(58,110,168,0.35), transparent 70%), linear-gradient(150deg, #0B2545 0%, #081A33 100%)" />
  );
}
