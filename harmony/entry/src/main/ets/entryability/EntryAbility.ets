import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';

const TAG: string = 'Qiupiaojia';

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    console.info(`${TAG} onCreate`);
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err) => {
      if (err.code) {
        console.error(`${TAG} failed to load Index: ${JSON.stringify(err)}`);
        return;
      }
      try {
        windowStage.getMainWindowSync().setWindowBackgroundColor('#F5F0E5');
      } catch (error) {
        console.warn(`${TAG} setWindowBackgroundColor failed: ${JSON.stringify(error)}`);
      }
    });
  }
}
