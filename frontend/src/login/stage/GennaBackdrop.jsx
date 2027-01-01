// Genna, Ethiopian Christmas, as a login design of its own.
import SceneBackdrop from './SceneBackdrop';
import { createGenna } from './genna';

const WORDS = [{ title: 'Genna night in Lalibela', text: 'The Church of Saint George, cut from one single rock about 800 years ago.' }];
export default function GennaBackdrop(props) { return <SceneBackdrop {...props} make={createGenna} captions={WORDS} />; }
