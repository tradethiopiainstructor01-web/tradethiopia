// What to do after downloading the desktop app, for each file.
import { FILES } from './desktopOs.mjs';

export default function InstallSteps({ file }) {
  if (file === FILES.windows) {
    return <>Open <b>{file}</b> from your downloads. If Windows says it protected your PC, choose <b>More info</b>, then <b>Run anyway</b>. Sign in with your usual account.</>;
  }
  if (file === FILES.deb) {
    return <>Open <b>{file}</b> from your Downloads folder and choose <b>Install</b> in the App Center. If it opens in Archive Manager instead, right-click it and choose <b>Open With</b> → <b>App Center</b>. Then open <b>Trade Ethiopia</b> from your apps and sign in.</>;
  }
  return <>Right-click <b>{file}</b> in your Downloads folder, choose <b>Properties</b>, turn on <b>Allow executing file as program</b>, then open it and sign in.</>;
}
