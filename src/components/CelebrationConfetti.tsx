import { useEffect } from 'react';
import confetti from 'canvas-confetti';

interface CelebrationConfettiProps {
  active: boolean;
}

export function CelebrationConfetti({ active }: CelebrationConfettiProps) {
  useEffect(() => {
    if (!active) return;

    // Single lightweight burst to stay 60fps on mobile phones, tablets, laptops, and projectors
    confetti({
      particleCount: 35,
      spread: 58,
      startVelocity: 32,
      ticks: 140,
      origin: { y: 0.62 },
      colors: ['#fbbf24', '#f5d77f', '#fef08a', '#ffffff'],
      disableForReducedMotion: true
    });
  }, [active]);

  return null;
}
