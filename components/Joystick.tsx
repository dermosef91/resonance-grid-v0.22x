
import React, { useEffect, useState } from 'react';
import { Vector2 } from '../types';
import { inputSystem } from '../services/InputSystem';

interface JoystickProps {}

export const Joystick: React.FC<JoystickProps> = () => {
  const [active, setActive] = useState(false);
  const [origin, setOrigin] = useState<Vector2 | null>(null);
  const [position, setPosition] = useState<Vector2>({ x: 0, y: 0 });

  const handleStart = (e: React.TouchEvent | React.MouseEvent) => {
    // Only capture if it's the first touch or left mouse button
    if ('button' in e && e.button !== 0) return;
    
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    
    setActive(true);
    const newOrigin = { x: clientX, y: clientY };
    setOrigin(newOrigin);
    setPosition(newOrigin);
    inputSystem.setJoystickVector({ x: 0, y: 0 });
  };

  const handleMove = (e: TouchEvent | MouseEvent) => {
    if (!active || !origin) return;

    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    const dx = clientX - origin.x;
    const dy = clientY - origin.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const maxDist = 36; // Reduced from 60 to match smaller size
    
    const angle = Math.atan2(dy, dx);
    const clampedDist = Math.min(distance, maxDist);
    
    const x = Math.cos(angle) * clampedDist;
    const y = Math.sin(angle) * clampedDist;

    setPosition({ 
      x: origin.x + x, 
      y: origin.y + y 
    });

    inputSystem.setJoystickVector({ 
      x: x / maxDist, 
      y: y / maxDist 
    });
  };

  const handleEnd = () => {
    setActive(false);
    setOrigin(null);
    inputSystem.setJoystickVector({ x: 0, y: 0 });
  };

  useEffect(() => {
    if (active) {
      window.addEventListener('touchmove', handleMove, { passive: false });
      window.addEventListener('touchend', handleEnd);
      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleEnd);
    }
    return () => {
      window.removeEventListener('touchmove', handleMove);
      window.removeEventListener('touchend', handleEnd);
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleEnd);
    };
  }, [active, origin]);

  return (
    <div 
      className="fixed inset-0 z-50 touch-none select-none bg-transparent"
      onMouseDown={handleStart}
      onTouchStart={handleStart}
    >
      {active && origin && (
        <>
          {/* Base Ring at Origin - Scaled down ~40% and made more transparent */}
          <div 
            className="fixed w-[76px] h-[76px] rounded-full border-2 border-white/15 flex items-center justify-center pointer-events-none"
            style={{
              left: origin.x - 38,
              top: origin.y - 38,
            }}
          >
             <div className="w-1 h-1 bg-orange-500 rounded-full"></div>
          </div>

          {/* Draggable Knob - Scaled down ~40% and made more transparent */}
          <div 
            className="fixed w-[38px] h-[38px] rounded-full bg-orange-500/30 border-2 border-white/40 shadow-[0_0_20px_rgba(255,102,0,0.25)] pointer-events-none"
            style={{
              left: position.x - 19,
              top: position.y - 19,
            }}
          />
        </>
      )}
    </div>
  );
};
