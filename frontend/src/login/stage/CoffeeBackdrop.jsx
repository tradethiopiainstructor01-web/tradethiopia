// The coffee journey as a login design of its own.
import SceneBackdrop from './SceneBackdrop';
import { createJourney } from './coffee';
import { STEPS } from './coffeeSteps';

export default function CoffeeBackdrop(props) { return <SceneBackdrop {...props} make={createJourney} captions={STEPS} />; }
