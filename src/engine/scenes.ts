import { omegaFragment } from './shaders/omega.frag.ts';
import { aureliaFragment } from './shaders/aurelia.frag.ts';
import { vesperFragment } from './shaders/vesper.frag.ts';
import { echoFragment } from './shaders/echo.frag.ts';
import { zhulongFragment } from './shaders/zhulong.frag.ts';
import { verdantFragment } from './shaders/verdant.frag.ts';
import { pilgrimFragment } from './shaders/pilgrim.frag.ts';
import type { TargetId } from '../data/targets';

export const SCENE_FRAGMENTS: Record<TargetId, string> = {
  omega: omegaFragment,
  aurelia: aureliaFragment,
  vesper: vesperFragment,
  echo: echoFragment,
  zhulong: zhulongFragment,
  verdant: verdantFragment,
  pilgrim: pilgrimFragment,
};
