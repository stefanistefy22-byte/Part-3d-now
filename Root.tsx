import React from 'react';
import { Composition } from 'remotion';
import { BlockyStory, TOTAL } from './Scene';
export const RemotionRoot: React.FC = () => (
  <Composition id="BlockyStory" component={BlockyStory} durationInFrames={TOTAL} fps={30} width={1080} height={1920} />
);
