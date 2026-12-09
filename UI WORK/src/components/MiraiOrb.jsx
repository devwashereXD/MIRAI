import React from 'react';
import TransformingHexOrb from './TransformingHexOrb';
import SingularityOrb from './SingularityOrb';
import FieryOrb from './FieryOrb';
import { getSavedOrbDesign } from '../services/miraiOrbDesigns';

const ORB_COMPONENTS = {
  hex: TransformingHexOrb,
  singularity: SingularityOrb,
  fiery: FieryOrb,
};

export default function MiraiOrb({ design, ...props }) {
  const selectedDesign = ORB_COMPONENTS[design] ? design : getSavedOrbDesign();
  const OrbComponent = ORB_COMPONENTS[selectedDesign] || TransformingHexOrb;
  return <OrbComponent {...props} />;
}
