/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, useCallback } from "react";
// @ts-ignore
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import { 
  Satellite, 
  Cpu, 
  Trash2, 
  Wrench, 
  Battery, 
  Zap,
  Flame,
  ShieldAlert,
  Activity,
  Target,
  Thermometer,
  RefreshCw,
  AlertTriangle
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface TrashItem {
  id: string;
  type: 'satellite' | 'vessel' | 'scrap' | 'wrench' | 'battery';
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  rotationSpeed: number;
  scale: number;
  health: number;
  isGrabbing: boolean;
  isCaptured: boolean;
}

const TRASH_TYPES = ['scrap', 'wrench', 'battery'] as const;
const SATELLITE_TYPES = ['satellite', 'vessel'] as const;

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isModelLoading, setIsModelLoading] = useState(true);
  const [hands, setHands] = useState<{ x: number; y: number; isPinching: boolean }[]>([]);
  
  const [trash, setTrash] = useState<TrashItem[]>([]);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [orbitStability, setOrbitStability] = useState(100);
  const [isGameOver, setIsGameOver] = useState(false);
  const [showComboAnim, setShowComboAnim] = useState(false);

  // 1. MediaPipe Setup
  useEffect(() => {
    let active = true;
    let currentStream: MediaStream | null = null;
    let handLandmarker: HandLandmarker | null = null;
    let animationFrameId: number;

    async function initialize() {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setCameraError("Camera API not supported.");
          return;
        }
        
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
        });
        
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        
        currentStream = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await new Promise((resolve) => {
            if (!videoRef.current) return resolve(null);
            videoRef.current.onloadedmetadata = () => resolve(null);
          });
        }

        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm"
        );
        handLandmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
            delegate: "GPU"
          },
          runningMode: "VIDEO",
          numHands: 2
        });
        
        if (!active) return;
        setIsModelLoading(false);

        let lastVideoTime = -1;
        
        function detectFrame() {
          if (!active || !videoRef.current || !handLandmarker) return;
          
          if (videoRef.current.readyState >= 2) {
            const startTimeMs = performance.now();
            if (lastVideoTime !== videoRef.current.currentTime) {
              lastVideoTime = videoRef.current.currentTime;
              const results = handLandmarker.detectForVideo(videoRef.current, startTimeMs);
              
              if (results.landmarks && results.landmarks.length > 0) {
                const newHands = results.landmarks.map((landmarks) => {
                  const thumb = landmarks[4];
                  const index = landmarks[8];
                  
                  // Calculate raw pixel distance for pinching
                  const dx = (thumb.x - index.x) * videoRef.current!.videoWidth;
                  const dy = (thumb.y - index.y) * videoRef.current!.videoHeight;
                  const distance = Math.sqrt(dx * dx + dy * dy);
                  
                  const isPinching = distance < 50;
                  if (isPinching) console.log("Đang gắp!");

                  // Cursor position is midpoint between thumb and index
                  return {
                    x: 1 - (thumb.x + index.x) / 2,
                    y: (thumb.y + index.y) / 2,
                    isPinching
                  };
                });
                setHands(newHands);
              } else {
                setHands([]);
              }
            }
          }
          animationFrameId = requestAnimationFrame(detectFrame);
        }
        detectFrame();

      } catch (err: any) {
        console.error("Initialization error:", err);
        setCameraError(err.message || "Failed to initialize AR tracking.");
      }
    }
    
    initialize();

    return () => {
      active = false;
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      if (currentStream) currentStream.getTracks().forEach((track) => track.stop());
      if (handLandmarker) handLandmarker.close();
    };
  }, []);

  // 2. Game Logic: Spawning & Movement
  const spawnTrash = useCallback(() => {
    if (isGameOver) return;
    
    const side = Math.floor(Math.random() * 4);
    let x = 0, y = 0, vx = 0, vy = 0;
    
    // Debris trifts down from top mostly, but can come from sides
    const speed = 0.001 + Math.random() * 0.002;
    const isSatellite = Math.random() < 0.2;
    
    if (side === 0) { // Top
      x = Math.random(); y = -0.1;
      vx = (0.5 - x) * 0.002; vy = speed;
    } else if (side === 1) { // Left
      x = -0.1; y = Math.random();
      vx = speed; vy = (0.5 - y) * 0.002;
    } else { // Right
      x = 1.1; y = Math.random();
      vx = -speed; vy = (0.5 - y) * 0.002;
    }

    const newItem: TrashItem = {
      id: Math.random().toString(36).substr(2, 9),
      type: isSatellite 
        ? SATELLITE_TYPES[Math.floor(Math.random() * SATELLITE_TYPES.length)]
        : TRASH_TYPES[Math.floor(Math.random() * TRASH_TYPES.length)],
      x, y, vx, vy,
      rotation: Math.random() * 360,
      rotationSpeed: (Math.random() - 0.5) * 2,
      scale: 0.8 + Math.random() * 0.5,
      health: 100,
      isGrabbing: false,
      isCaptured: false
    };

    setTrash(prev => [...prev, newItem]);
  }, [isGameOver]);

  useEffect(() => {
    const interval = setInterval(spawnTrash, 2000);
    return () => clearInterval(interval);
  }, [spawnTrash]);

  // Game Loop: Update positions and check collisions
  useEffect(() => {
    if (isGameOver) return;

    const loop = setInterval(() => {
      setTrash(prev => {
        const next = prev.map(item => {
          let grabbedBy: {x: number, y: number} | null = null;
          
          for (const hand of hands) {
            if (hand.isPinching) {
              const dx = hand.x - item.x;
              const dy = hand.y - item.y;
              const dist = Math.sqrt(dx * dx + dy * dy);
              if (dist < 0.08) {
                grabbedBy = hand;
                break;
              }
            }
          }

          const isTrash = TRASH_TYPES.includes(item.type as any);
          const isIncinerator = item.x > 0.75 && item.y > 0.75;
          const isCaptured = item.isGrabbing && isIncinerator;

          if (grabbedBy) {
            return { ...item, x: grabbedBy.x, y: grabbedBy.y, isGrabbing: true };
          }

          // Floating movement
          const waveX = Math.sin(Date.now() * 0.002 + parseInt(item.id, 36)) * 0.0005;
          const waveY = Math.cos(Date.now() * 0.002 + parseInt(item.id, 36)) * 0.0005;

          return {
            ...item,
            x: item.x + item.vx + waveX,
            y: item.y + item.vy + waveY,
            rotation: item.rotation + item.rotationSpeed,
            isGrabbing: false,
            isCaptured
          };
        });

        const filtered = next.filter(item => {
          const isOffScreen = item.x < -0.2 || item.x > 1.2 || item.y < -0.2 || item.y > 1.2;
          const isTrash = TRASH_TYPES.includes(item.type as any);

          if (item.isCaptured) {
            if (isTrash) {
              setScore(s => s + 10);
              setCombo(c => {
                const nextC = c + 1;
                if (nextC === 3) {
                  setShowComboAnim(true);
                  setTimeout(() => setShowComboAnim(false), 2000);
                  setScore(s => s + 20); // Bonus
                }
                return nextC;
              });
            } else {
              // Hit a satellite
              setScore(s => Math.max(0, s - 20));
              setCombo(0);
              setOrbitStability(os => Math.max(0, os - 15));
            }
            return false;
          }
          
          if (isOffScreen) {
            if (isTrash) setOrbitStability(s => Math.max(0, s - 5));
            return false;
          }
          
          return true;
        });

        return filtered;
      });
    }, 16);

    return () => clearInterval(loop);
  }, [hands, isGameOver]);

  useEffect(() => {
    if (orbitStability <= 0) {
      setIsGameOver(true);
    }
  }, [orbitStability]);

  const resetGame = () => {
    setTrash([]);
    setScore(0);
    setCombo(0);
    setOrbitStability(100);
    setIsGameOver(false);
  };

  return (
    <div className="relative w-full h-screen bg-black overflow-hidden font-mono text-white">
      {/* 1. Camera Feed */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="absolute inset-0 w-full h-full object-fill z-0 -scale-x-100 opacity-60"
      />

      {/* 2. Starfield / Background FX */}
      <div className="absolute inset-0 pointer-events-none z-0">
        <div className="absolute inset-0 bg-gradient-to-br from-indigo-900/10 to-black/60"></div>
        <div className="absolute top-0 left-0 w-full h-full opacity-20 bg-[url('https://www.transparenttextures.com/patterns/stardust.png')]"></div>
      </div>

      {/* 3. Incinerator Area (Bottom-Right) */}
      <div className="absolute bottom-10 right-10 w-48 h-48 border-4 border-dashed border-red-500/30 rounded-full flex flex-col items-center justify-center bg-red-900/20 backdrop-blur-sm shadow-[0_0_50px_rgba(239,68,68,0.3)]">
        <Flame className="w-16 h-16 text-red-500 animate-pulse" />
        <p className="text-[10px] uppercase font-bold text-red-400 tracking-tighter">Plasma Incinerator</p>
      </div>

      {/* 4. Game Elements */}
      <div className="absolute inset-0 z-10 pointer-events-none">
        {/* Trash Items */}
        <AnimatePresence>
          {trash.map(item => (
            <motion.div
              key={item.id}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ 
                scale: item.scale, 
                opacity: 1,
                left: `${item.x * 100}%`,
                top: `${item.y * 100}%`,
                rotate: item.rotation
              }}
              exit={{ scale: 1.5, opacity: 0 }}
              className="absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
            >
              <div className={`relative p-4 rounded-full transition-colors duration-200 ${item.isGrabbing ? 'bg-cyan-500/40 shadow-[0_0_30px_#06b6d4]' : 'bg-white/5'}`}>
                {item.type === 'satellite' && <Satellite className="w-12 h-12 text-blue-300" />}
                {item.type === 'vessel' && <Zap className="w-10 h-10 text-cyan-400" />}
                {item.type === 'scrap' && <Trash2 className="w-10 h-10 text-gray-400" />}
                {item.type === 'wrench' && <Wrench className="w-8 h-8 text-yellow-200" />}
                {item.type === 'battery' && <Battery className="w-8 h-8 text-red-400" />}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>

        {/* Combo Animation */}
        <AnimatePresence>
          {showComboAnim && (
            <motion.div
              initial={{ scale: 0, opacity: 0, y: 50 }}
              animate={{ scale: 1.5, opacity: 1, y: 0 }}
              exit={{ scale: 2, opacity: 0, y: -50 }}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-orange-500 font-black text-6xl italic drop-shadow-[0_0_20px_white]"
            >
              TRIPLE COMBO!
            </motion.div>
          )}
        </AnimatePresence>

        {/* Hand Cursors */}
        {hands.map((h, i) => (
          <div 
            key={i}
            className="absolute -translate-x-1/2 -translate-y-1/2 z-50 pointer-events-none"
            style={{ left: `${h.x * 100}%`, top: `${h.y * 100}%` }}
          >
            {/* Pinch Reticle */}
            <div className={`w-12 h-12 border-2 rounded-full flex items-center justify-center transition-all duration-200 ${h.isPinching ? 'bg-cyan-500 scale-125 border-white shadow-[0_0_40px_cyan]' : 'border-cyan-400/50 bg-cyan-400/10'}`}>
              <motion.div 
                animate={h.isPinching ? { scale: [1, 1.3, 1] } : {}}
                className="w-2 h-2 bg-white rounded-full"
              />
            </div>
            
            {/* Visual labels for education */}
            {h.isPinching && (
              <div className="absolute -top-12 left-1/2 -translate-x-1/2 whitespace-nowrap bg-black/80 px-2 py-1 border border-cyan-500 rounded text-[10px] uppercase font-bold text-cyan-400">
                Đang gắp!
              </div>
            )}
          </div>
        ))}
      </div>

      {/* 5. HUD */}
      <div className="absolute inset-0 z-40 pointer-events-none flex flex-col p-8">
        {/* Top Bar */}
        <div className="flex justify-between items-start">
          <div className="space-y-4">
            <div className="bg-black/60 backdrop-blur-md border-l-4 border-cyan-500 p-4">
              <p className="text-[10px] uppercase tracking-widest text-cyan-500/70 font-bold mb-1">CHIẾN DỊCH KESSLER</p>
              <h1 className="text-3xl font-black text-white italic tracking-tighter">SCORE: {score}</h1>
            </div>
            
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-3 bg-black/60 backdrop-blur-md border border-white/10 p-4 rounded-sm">
                <ShieldAlert className={`w-6 h-6 ${orbitStability < 30 ? 'text-red-500 animate-pulse' : 'text-green-400'}`} />
                <div className="flex-1 min-w-[200px]">
                  <p className="text-[10px] uppercase tracking-widest text-white/50">Độ ổn định quỹ đạo</p>
                  <div className="w-full h-2 bg-white/10 rounded-full mt-1 overflow-hidden">
                    <div 
                      className={`h-full transition-all duration-500 ${orbitStability < 30 ? 'bg-red-500 shadow-[0_0_15px_red]' : 'bg-green-400'}`}
                      style={{ width: `${orbitStability}%` }}
                    />
                  </div>
                </div>
              </div>

              {combo > 0 && (
                <motion.div 
                  initial={{ x: -20, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  className="bg-orange-500/20 border border-orange-500 p-3 rounded-sm flex items-center justify-between"
                >
                  <span className="text-sm font-bold text-orange-500">COMBO</span>
                  <span className="text-xl font-black text-white">x{combo}</span>
                </motion.div>
              )}
            </div>
          </div>

          <div className="bg-black/60 backdrop-blur-md border border-white/10 p-4 rounded-sm text-right">
             <p className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Cấp độ nguy hiểm</p>
             <div className="flex items-center gap-2 justify-end text-red-500">
               <span className="text-xs font-bold">KESSLER RISK: HIGH</span>
               <AlertTriangle className="w-4 h-4 animate-pulse" />
             </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-auto flex justify-between items-end">
          <div className="bg-black/40 backdrop-blur-sm p-4 border-l-2 border-cyan-500">
            <div className="flex items-center gap-2 text-cyan-500/80 text-[10px] uppercase tracking-tighter">
              <Activity className="w-3 h-3" />
              <span>Spectral Sync: Active</span>
            </div>
            <div className="mt-1 flex gap-1">
              {[...Array(10)].map((_, i) => (
                <div key={i} className="w-1 h-4 bg-cyan-500/20" style={{ height: `${Math.random() * 20 + 5}px` }} />
              ))}
            </div>
          </div>
          
          <div className="flex flex-col items-end gap-4">
            <div className="bg-black/60 backdrop-blur-md border border-white/10 p-4 rounded-sm flex items-center gap-4">
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-widest text-white/50">Operator</p>
                <p className="text-xs font-bold text-white">CDR. NAVIGATOR</p>
              </div>
              <div className="w-10 h-10 rounded-full border border-cyan-500/30 overflow-hidden">
                <img src="https://picsum.photos/seed/pilot/100/100" alt="Pilot" referrerPolicy="no-referrer" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Overlays */}
      {isModelLoading && !cameraError && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black text-cyan-400">
          <motion.div 
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
            className="w-12 h-12 border-2 border-cyan-400 border-t-transparent rounded-full mb-4"
          />
          <p className="tracking-[0.3em] uppercase text-xs animate-pulse">Initializing Orbit Cleaners...</p>
        </div>
      )}

      {cameraError && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/90 p-8 text-center">
          <div className="max-w-md p-8 border border-red-500/50 bg-red-500/5 rounded-lg">
            <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-red-500 mb-2">System Failure</h2>
            <p className="text-sm text-white/70 mb-6">{cameraError}</p>
            <p className="text-xs text-white/40">Please grant camera access and refresh.</p>
          </div>
        </div>
      )}

      {isGameOver && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-8">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="max-w-md w-full p-8 border border-cyan-500/30 bg-black/90 text-center"
          >
            <AlertTriangle className="w-16 h-16 text-red-500 mx-auto mb-4" />
            <h2 className="text-3xl font-bold text-white mb-2 tracking-tighter uppercase">Orbit Collapsed</h2>
            <p className="text-white/60 mb-8 uppercase text-xs tracking-widest">Too much debris has escaped. The Kessler Syndrome has begun.</p>
            
            <div className="grid grid-cols-2 gap-4 mb-8">
              <div className="p-4 bg-white/5 border border-white/10">
                <p className="text-[10px] text-white/40 uppercase">Final Score</p>
                <p className="text-xl font-bold text-cyan-400">{score.toLocaleString()}</p>
              </div>
              <div className="p-4 bg-white/5 border border-white/10">
                <p className="text-[10px] text-white/40 uppercase">Rank</p>
                <p className="text-xl font-bold text-white">SCRAPPER</p>
              </div>
            </div>

            <button 
              onClick={resetGame}
              className="w-full py-4 bg-cyan-500 text-black font-bold uppercase tracking-widest hover:bg-cyan-400 transition-colors flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-5 h-5" />
              Re-Initialize Mission
            </button>
          </motion.div>
        </div>
      )}
    </div>
  );
}
