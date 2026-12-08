import { useState, useRef, useEffect } from "react";
import { Play, Pause, SkipBack, SkipForward, Repeat, Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";

import { Track } from "@/pages/Index";
import { TrackThumbnail } from "@/components/TrackThumbnail";
import { useVolume } from "@/contexts/VolumeContext";
import { mediaSession } from "@/lib/mediaSession";
import { nativeMediaControls } from "@/lib/nativeMediaControls";
import { getTrackArtwork } from "@/lib/trackArtwork";
import { NowPlayingNative } from "@/lib/iosNowPlaying";
import { Capacitor } from "@capacitor/core";
import { useAudioElementGain } from "@/hooks/useAudioElementGain";

interface MusicPlayerProps {
  track: Track;
  onNext?: () => void;
  onPrevious?: () => void;
  onEnded?: () => void;
  autoPlay?: boolean;
  playlistName?: string;
  onAudioElement?: (audio: HTMLAudioElement | null) => void;
  onPlaybackStart?: (trackId: string) => void;
}

export const MusicPlayer = ({ track, onNext, onPrevious, onEnded, autoPlay = false, playlistName, onAudioElement, onPlaybackStart }: MusicPlayerProps) => {
  const { masterVolume } = useVolume();
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [volume, setVolume] = useState(75);
  const [isMuted, setIsMuted] = useState(false);
  const [isShuffled, setIsShuffled] = useState(false);
  const [repeatMode, setRepeatMode] = useState<'off' | 'one' | 'all'>('off');
  const audioRef = useRef<HTMLAudioElement>(null);
  const lastSkipRef = useRef(0);
  const countedPlaybackRef = useRef<string | null>(null);
  useEffect(() => {
    onAudioElement?.(audioRef.current);
    return () => onAudioElement?.(null);
  }, [onAudioElement]);

  // Set up media session callbacks FIRST before initializing controls
  useEffect(() => {
    const isNative = Capacitor.isNativePlatform();
    
    const callbacks = {
      onPlay: () => {
        const audio = audioRef.current;
        if (!audio) return;
        const resume = () => audio.play().then(() => setIsPlaying(true));
        resume().catch(() => {
          // iOS may drop the paused media buffer after a long lock; reload in place.
          const position = audio.currentTime;
          audio.load();
          audio.addEventListener('loadedmetadata', () => {
            audio.currentTime = position;
            resume().catch(error => console.error('Error playing from media controls:', error));
          }, { once: true });
        });
      },
      onPause: () => {
        if (audioRef.current) {
          audioRef.current.pause();
          setIsPlaying(false);
        }
      },
      // The lockscreen can deliver the same tap through both the native plugin
      // and the WebView media session; ignore the duplicate.
      onNext: () => {
        const now = Date.now();
        if (now - lastSkipRef.current < 500) return;
        lastSkipRef.current = now;
        if (onNext) onNext();
      },
      onPrevious: () => {
        const now = Date.now();
        if (now - lastSkipRef.current < 500) return;
        lastSkipRef.current = now;
        if (onPrevious) onPrevious();
      },
      onSeek: (time: number) => {
        if (audioRef.current) {
          audioRef.current.currentTime = time;
          setCurrentTime(time);
        }
      }
    };
    
    if (isNative) {
      nativeMediaControls.setCallbacks(callbacks);
      // CRITICAL on iOS: also register navigator.mediaSession handlers so iOS
      // keeps the JS thread alive in the background and forwards lockscreen
      // play/pause to JS (where the HTML5 <audio> actually lives).
      mediaSession.setCallbacks(callbacks);
    } else {
      mediaSession.setCallbacks(callbacks);
    }
  }, [onNext, onPrevious]);

  useEffect(() => {
    const isIosNative = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
    let remotePauseListener: { remove: () => Promise<void> } | null = null;

    const pauseAudioImmediately = (source: string) => {
      const audio = audioRef.current;
      if (!audio) {
        console.log(`🍎 Direct pause bridge ignored (${source}) - audioRef unavailable`);
        return;
      }

      console.log(`🍎 Direct pause bridge triggered from ${source}`, {
        paused: audio.paused,
        currentTime: audio.currentTime,
        readyState: audio.readyState,
      });

      audio.pause();
      setIsPlaying(false);

      if (isIosNative) {
        nativeMediaControls.updatePlaybackState(false, audio.currentTime);
      } else {
        mediaSession.updatePlaybackState(false, audio.currentTime);
      }
    };

    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.setActionHandler('pause', () => {
          pauseAudioImmediately('navigator.mediaSession.pause');
        });
        console.log('🍎 navigator.mediaSession pause handler registered in MusicPlayer');
      } catch (error) {
        console.error('❌ Failed to register navigator.mediaSession pause handler:', error);
      }
    }

    if (isIosNative) {
      NowPlayingNative.addListener('remoteCommand', (event) => {
        if (event.action === 'pause') {
          pauseAudioImmediately('NowPlayingNative.remoteCommand.pause');
        }
      })
        .then((listener) => {
          remotePauseListener = listener;
          console.log('🍎 Direct iOS remoteCommand pause listener registered in MusicPlayer');
        })
        .catch((error) => {
          console.error('❌ Failed to register direct iOS remoteCommand pause listener:', error);
        });
    }

    return () => {
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.setActionHandler('pause', null);
        } catch (error) {
          console.warn('⚠️ Failed to clear navigator.mediaSession pause handler:', error);
        }
      }

      if (remotePauseListener) {
        remotePauseListener.remove().catch((error) => {
          console.warn('⚠️ Failed to remove direct iOS remoteCommand pause listener:', error);
        });
      }
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.src = track.audioUrl;
      audioRef.current.load();
      
      // Enable background playback and update media session
      const isNative = Capacitor.isNativePlatform();
      
      // Resolve the square video thumbnail for the lockscreen notification
      // (falls back to the app icon when the track has no video).
      const pushMetadata = (artwork: string | null) => {
        const meta = {
          title: track.title,
          artist: track.artist || 'TKPlaylist',
          duration: track.duration,
          artwork: artwork || undefined,
        };
        if (isNative) {
          // Native plugin for lockscreen metadata
          nativeMediaControls.updateTrack(meta, playlistName);
          // ALSO declare the track via navigator.mediaSession so iOS keeps the
          // JS thread responsive to lockscreen play/pause in background.
          mediaSession.updateTrack(meta, playlistName, artwork);
        } else {
          mediaSession.enableBackgroundPlayback();
          mediaSession.updateTrack(meta, playlistName, artwork);
        }
      };
      getTrackArtwork(track)
        .then(pushMetadata)
        .catch(() => pushMetadata(null));
      
      // Always play when autoPlay is true, regardless of current playing state
      if (autoPlay) {
        const playPromise = audioRef.current.play();
        if (playPromise !== undefined) {
          playPromise.then(() => {
            setIsPlaying(true);
            if (isNative) {
              nativeMediaControls.updatePlaybackState(true, currentTime);
            } else {
              mediaSession.updatePlaybackState(true, currentTime);
            }
          }).catch(error => {
            console.error('Error playing audio:', error);
            // Retry after a short delay if autoPlay fails
            setTimeout(() => {
              if (audioRef.current) {
                audioRef.current.play().then(() => {
                  setIsPlaying(true);
                  if (isNative) {
                    nativeMediaControls.updatePlaybackState(true, currentTime);
                  } else {
                    mediaSession.updatePlaybackState(true, currentTime);
                  }
                }).catch(retryError => {
                  console.error('Retry failed:', retryError);
                });
              }
            }, 100);
          });
        }
      } else if (isPlaying) {
        // Manual play when not auto-playing but was already playing
        audioRef.current.play().then(() => {
          setIsPlaying(true);
          if (isNative) {
            nativeMediaControls.updatePlaybackState(true, currentTime);
          } else {
            mediaSession.updatePlaybackState(true, currentTime);
          }
        }).catch(error => {
          console.error('Error playing audio:', error);
        });
      }
    }
  }, [track.audioUrl, track.playbackKey, autoPlay, playlistName]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const updateTime = () => {
      const newTime = audio.currentTime;
      setCurrentTime(newTime);
    };
    const handlePlay = () => {
      setIsPlaying(true);
      const playbackId = `${track.id}:${track.playbackKey || 'initial'}`;
      if (countedPlaybackRef.current !== playbackId) {
        countedPlaybackRef.current = playbackId;
        onPlaybackStart?.(track.id);
      }
      const isNative = Capacitor.isNativePlatform();
      if (isNative) {
        nativeMediaControls.updatePlaybackState(true, audio.currentTime);
      } else {
        mediaSession.updatePlaybackState(true, audio.currentTime);
      }
    };
    const handlePause = () => {
      setIsPlaying(false);
      const isNative = Capacitor.isNativePlatform();
      if (isNative) {
        nativeMediaControls.updatePlaybackState(false, audio.currentTime);
      } else {
        mediaSession.updatePlaybackState(false, audio.currentTime);
      }
    };
    
    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
      const isNative = Capacitor.isNativePlatform();
      if (isNative) {
        nativeMediaControls.updatePlaybackState(false, 0);
      } else {
        mediaSession.updatePlaybackState(false, 0);
      }
      // Always call onEnded to let parent handle repeat logic and next track
      if (onEnded) {
        onEnded();
      }
    };

    audio.addEventListener('timeupdate', updateTime);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('timeupdate', updateTime);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
    };
  }, [onEnded, isPlaying, onPlaybackStart, track.id, track.playbackKey]);

  // Smooth position updates for lockscreen notification (Android/iOS)
  useEffect(() => {
    if (!isPlaying || !audioRef.current) return;

    const isNative = Capacitor.isNativePlatform();
    
    // Update lockscreen position every second for smooth progress
    const updateInterval = setInterval(() => {
      const audio = audioRef.current;
      if (audio && !isNaN(audio.currentTime)) {
        if (isNative) {
          nativeMediaControls.updatePlaybackState(true, audio.currentTime);
        } else {
          mediaSession.updatePlaybackState(true, audio.currentTime);
        }
      }
    }, 1000);

    return () => clearInterval(updateInterval);
  }, [isPlaying]);

  const finalVolume = isMuted ? 0 : (volume / 100) * (masterVolume / 100);
  useAudioElementGain(audioRef, finalVolume);
  useEffect(() => {
    if (audioRef.current) {
      // Keep element volume in sync as a fallback for non-iOS platforms.
      audioRef.current.volume = finalVolume;
    }
  }, [finalVolume]);

  const togglePlayPause = async () => {
    if (!audioRef.current) return;

    const isNative = Capacitor.isNativePlatform();
    
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
      if (isNative) {
        nativeMediaControls.updatePlaybackState(false, currentTime);
      } else {
        mediaSession.updatePlaybackState(false, currentTime);
      }
    } else {
      try {
        await audioRef.current.play();
        setIsPlaying(true);
        if (isNative) {
          nativeMediaControls.updatePlaybackState(true, currentTime);
        } else {
          mediaSession.updatePlaybackState(true, currentTime);
        }
      } catch (error) {
        console.error('Error playing audio:', error);
      }
    }
  };

  const handleSeek = (value: number[]) => {
    if (audioRef.current && track.duration) {
      const newTime = (value[0] / 100) * track.duration;
      audioRef.current.currentTime = newTime;
      setCurrentTime(newTime);
    }
  };

  const formatTime = (time: number) => {
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const getRepeatIcon = () => {
    if (repeatMode === 'one') return <Repeat className="h-4 w-4" />;
    if (repeatMode === 'all') return <Repeat className="h-4 w-4" />;
    return <Repeat className="h-4 w-4" />;
  };

  const toggleRepeat = () => {
    const modes: ('off' | 'one' | 'all')[] = ['off', 'one', 'all'];
    const currentIndex = modes.indexOf(repeatMode);
    const nextIndex = (currentIndex + 1) % modes.length;
    setRepeatMode(modes[nextIndex]);
  };

  const progressPercentage = track.duration ? (currentTime / track.duration) * 100 : 0;

  return (
    <div className="music-player-surface">
      <audio ref={audioRef} />

      <div className="player-layout">
        <div className="player-main-row">
          <div className="player-identity">
            <div className="player-artwork" aria-hidden="true">
              <span className={`vinyl-disc ${isPlaying ? 'is-spinning' : ''}`} />
              <TrackThumbnail track={track} className="player-cover" />
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="truncate text-sm font-semibold text-foreground">{track.title}</h4>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {track.artist || 'TKPlaylist'}{playlistName ? ` • ${playlistName}` : ''}
              </p>
            </div>
          </div>

          <div className="player-controls" aria-label="Playback controls">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsShuffled(!isShuffled)}
              aria-label="Shuffle"
              aria-pressed={isShuffled}
              className={`player-secondary-control ${isShuffled ? 'text-primary' : 'text-muted-foreground'}`}
            >
              <Shuffle className="h-4 w-4" />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={onPrevious}
              aria-label="Previous track"
              disabled={!onPrevious}
              className="player-skip-control"
            >
              <SkipBack className="h-5 w-5 fill-current" />
            </Button>

            <Button
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="player-play-button"
              size="icon"
            >
              {isPlaying ? <Pause className="h-5 w-5 fill-current" /> : <Play className="ml-0.5 h-5 w-5 fill-current" />}
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={onNext}
              aria-label="Next track"
              disabled={!onNext}
              className="player-skip-control"
            >
              <SkipForward className="h-5 w-5 fill-current" />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={toggleRepeat}
              aria-label={`Repeat ${repeatMode}`}
              aria-pressed={repeatMode !== 'off'}
              className={`player-secondary-control ${repeatMode !== 'off' ? 'text-primary' : 'text-muted-foreground'}`}
            >
              {getRepeatIcon()}
              {repeatMode === 'one' && <span className="player-repeat-dot" />}
            </Button>
          </div>
        </div>

        <div className="player-progress-row">
          <span className="player-time">{formatTime(currentTime)}</span>
          <Slider
            value={[progressPercentage]}
            onValueChange={handleSeek}
            max={100}
            step={0.1}
            className="player-progress-slider"
            aria-label="Playback position"
          />
          <span className="player-time player-time--end">{formatTime(track.duration)}</span>
        </div>
      </div>
    </div>
  );
};