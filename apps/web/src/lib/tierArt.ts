import actualDev from '../assets/pixel/tier-actual-dev.png'
import commitFarmer from '../assets/pixel/tier-commit-farmer.png'
import npc from '../assets/pixel/tier-npc.png'
import slopMaster from '../assets/pixel/tier-slop-master.png'
import tutorialHell from '../assets/pixel/tier-tutorial-hell.png'

export const TIER_ART: Record<string, { sheet: string; tagline: string }> = {
  'slop-master': { sheet: slopMaster, tagline: 'Even the AI wants its name removed.' },
  'tutorial-hell': { sheet: tutorialHell, tagline: 'One more tutorial, then you start.' },
  npc: { sheet: npc, tagline: 'You might just be an NPC.' },
  'commit-farmer': { sheet: commitFarmer, tagline: 'Many green squares. No harvest.' },
  'actual-dev': { sheet: actualDev, tagline: 'Fine. You can code.' },
}
