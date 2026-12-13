import { Headphones, Download, Info, Trash2, RefreshCw, HardDrive, Music, FileMusic, User as UserIcon, LogOut, Crown, RotateCcw, Clock, Check, Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
import SubscriptionLegal from "@/components/SubscriptionLegal";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import { useState, useEffect } from "react";

import { storageService } from "@/lib/storageService";
import { audioStorageService } from "@/lib/audioStorage";
import { MusicManagementDialog } from "@/components/MusicManagementDialog";
import { Track } from "@/pages/Index";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Capacitor } from "@capacitor/core";
import { syncUserProfile, type UserProfile } from "@/lib/cloudSync";
import { revenueCatService } from "@/lib/revenueCat";
import type { DisplayMode } from '@/hooks/useDisplayMode';
import { ACCENT_THEMES, type AccentTheme } from '@/hooks/useAccentTheme';
import { videoStorage } from '@/lib/videoStorage';
import { signInWithNativeGoogle } from '@/lib/nativeGoogleAuth';

import type { User } from "@supabase/supabase-js";
interface SettingsTabProps {
  displayMode: DisplayMode;
  onDisplayModeChange: (mode: DisplayMode) => Promise<void>;
  displayModeReady: boolean;
  accentTheme: AccentTheme;
  onAccentThemeChange: (theme: AccentTheme) => Promise<void>;
  accentThemeReady: boolean;
  onClearAllData: () => void;
  onClearMusicFiles?: () => void;
  tracks: Track[];
  onDeleteTrack: (trackId: string) => void;
  likedTracks: Set<string>;
  onToggleLike: (trackId: string) => void;
  onRenameTrack: (trackId: string, newTitle: string) => void;
  isPremium: boolean;
  daysRemaining: number | null;
  trialExpired: boolean;
  onPurchase: (plan: "monthly" | "yearly") => Promise<boolean>;
  onRestore: () => Promise<boolean>;
}
export const SettingsTab = ({
  displayMode,
  onDisplayModeChange,
  displayModeReady,
  accentTheme,
  onAccentThemeChange,
  accentThemeReady,
  onClearAllData,
  onClearMusicFiles,
  tracks,
  onDeleteTrack,
  likedTracks,
  onToggleLike,
  onRenameTrack,
  isPremium,
  daysRemaining,
  trialExpired,
  onPurchase,
  onRestore
}: SettingsTabProps) => {


  const [autoPlay, setAutoPlay] = useState(true);
  const [crossfade, setCrossfade] = useState(false);
  const [highQuality, setHighQuality] = useState(true);
  const [storageInfo, setStorageInfo] = useState({
    tracks: 0,
    playlists: 0,
    audioFiles: 0
  });
  const [audioStats, setAudioStats] = useState({
    totalFiles: 0,
    estimatedSizeMB: 0
  });
  const [videoStats, setVideoStats] = useState({ files: 0, bytes: 0 });
  const [isClearMusicDialogOpen, setIsClearMusicDialogOpen] = useState(false);
  const [isMusicManagementOpen, setIsMusicManagementOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isSignOutDialogOpen, setIsSignOutDialogOpen] = useState(false);
  const [isDeleteAccountDialogOpen, setIsDeleteAccountDialogOpen] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [isPurchasing, setIsPurchasing] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [offeringsReady, setOfferingsReady] = useState(!Capacitor.isNativePlatform());
  const [selectedPlan, setSelectedPlan] = useState<"monthly" | "yearly">("yearly");
  const isNativeIOS = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';

  // Preload RevenueCat offerings as soon as Settings mounts so the Subscribe
  // button is never tapped before StoreKit products are available.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;
    (async () => {
      const offering = await revenueCatService.loadOfferings();
      if (!cancelled) setOfferingsReady(!!offering);
    })();
    return () => { cancelled = true; };
  }, []);


  // Check authentication state
  useEffect(() => {
    supabase.auth.getSession().then(({
      data: {
        session
      }
    }) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        syncUserProfile(session.user.id).then(profile => {
          setUserProfile(profile);
        });
      }
    });
    const {
      data: {
        subscription
      }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        setTimeout(() => {
          syncUserProfile(session.user.id).then(profile => {
            setUserProfile(profile);
          });
        }, 0);
      } else {
        setUserProfile(null);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  // Load storage information - updates when tracks change
  useEffect(() => {
    const loadStorageInfo = async () => {
      try {
        const [storage, audio] = await Promise.all([storageService.getStorageInfo(), audioStorageService.getAudioStorageStats()]);
        setStorageInfo(storage);
        setAudioStats(audio);
        setVideoStats(await videoStorage.stats());
      } catch (error) {
        console.error('Error loading storage info:', error);
      }
    };
    loadStorageInfo();
  }, [tracks]);
  const handleDeleteIndividualTrack = (trackId: string) => {
    // Update local storage info after deletion
    setStorageInfo(prev => ({
      ...prev,
      tracks: prev.tracks - 1
    }));
    setAudioStats(prev => ({
      ...prev,
      totalFiles: Math.max(0, prev.totalFiles - 1)
    }));

    // Call parent callback
    onDeleteTrack(trackId);
  };
  const handleClearMusicFiles = async () => {
    try {
      // Clear only music-related data, keep app settings
      if (onClearMusicFiles) await onClearMusicFiles();
      else await Promise.all([storageService.saveTracks([]), storageService.clearAudioFiles(), videoStorage.clear()]);

      // Update storage info
      const [storage, audio] = await Promise.all([storageService.getStorageInfo(), audioStorageService.getAudioStorageStats()]);
      setStorageInfo(storage);
      setAudioStats(audio);
      setVideoStats(await videoStorage.stats());
      setIsClearMusicDialogOpen(false);
    } catch (error) {
      console.error('Error clearing music files:', error);
    }
  };
  const handleSignInWithGoogle = async () => {
    setIsAuthLoading(true);
    try {
      if (Capacitor.isNativePlatform()) {
        await signInWithNativeGoogle();
        toast.success('Signed in with Google');
        return;
      }
      console.log('🔐 Starting Google sign-in', {
        native: Capacitor.isNativePlatform(),
        platform: Capacitor.getPlatform(),
      });

      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: window.location.origin,
      });
      if (result?.error) {
        console.error('Google sign in error:', result.error);
        toast.error(result.error.message || 'Google sign-in failed');
      } else if (!result?.redirected) {
        toast.success('Signed in with Google');
      }
    } catch (error: any) {
      console.error('Google sign in error:', error);
      toast.error(error?.message || 'Google sign-in failed');
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleSignInWithApple = async () => {
    setIsAuthLoading(true);
    try {
      if (isNativeIOS) {
        console.log('🍎 Starting native Apple sign-in');
        const { SignInWithApple } = await import('@capacitor-community/apple-sign-in');
        const rawNonce = Array.from(crypto.getRandomValues(new Uint8Array(32)))
          .map(b => b.toString(16).padStart(2, '0')).join('');
        // Apple expects a SHA-256 hash of the nonce; Supabase verifies it against the raw nonce.
        const hashBuffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawNonce));
        const hashedNonce = Array.from(new Uint8Array(hashBuffer))
          .map(b => b.toString(16).padStart(2, '0')).join('');

        const response = await SignInWithApple.authorize({
          clientId: 'app.lovable.cliptotrack',
          redirectURI: 'https://bveunrzlfoinerjkzqzh.supabase.co/auth/v1/callback',
          scopes: 'email name',
          nonce: hashedNonce,
        });

        console.log('🍎 Native Apple response received', {
          hasIdentityToken: Boolean(response?.response?.identityToken),
          hasEmail: Boolean(response?.response?.email),
        });

        const idToken = response?.response?.identityToken;
        if (!idToken) throw new Error('No identity token from Apple');

        const { error } = await supabase.auth.signInWithIdToken({
          provider: 'apple',
          token: idToken,
          nonce: rawNonce,
        });
        if (error) {
          console.error('Supabase Apple sign in error:', error);
          toast.error(error.message);
        } else {
          toast.success('Signed in with Apple');
        }
      } else {
        const result = await lovable.auth.signInWithOAuth("apple", {
          redirect_uri: Capacitor.isNativePlatform() ? "cliptotrack://app.lovable.cliptotrack" : window.location.origin,
        });
        if (result?.error) {
          console.error('Apple sign in error:', result.error);
          toast.error(result.error.message || 'Apple sign-in failed');
        } else if (!result?.redirected) {
          toast.success('Signed in with Apple');
        }
      }
    } catch (error: any) {
      if (error?.code === '1001' || /cancel/i.test(error?.message || '')) {
        console.log('ℹ️ Apple sign-in cancelled by user');
      } else {
        console.error('Apple sign in error:', error);
        toast.error(error?.message || 'Apple sign-in failed');
      }
    } finally {
      setIsAuthLoading(false);
    }
  };
  const handleSignOut = async () => {
    try {
      await supabase.auth.signOut();
      setIsSignOutDialogOpen(false);
    } catch (error) {
      console.error('Sign out error:', error);
    }
  };
  const handleDeleteAccount = async () => {
    setIsDeletingAccount(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast.error("You must be signed in.");
        return;
      }
      const { data, error } = await supabase.functions.invoke('delete-account', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (error || (data as any)?.error) {
        throw new Error(error?.message || (data as any)?.error || 'Failed to delete account');
      }
      toast.success("Your account has been deleted.");
      await supabase.auth.signOut();
      setIsDeleteAccountDialogOpen(false);
    } catch (err: any) {
      console.error('Delete account error:', err);
      toast.error(err?.message || "Failed to delete account.");
    } finally {
      setIsDeletingAccount(false);
    }
  };
  const handleSubscribeTap = async () => {
    console.log('👆 Subscribe button TAPPED');

    if (!Capacitor.isNativePlatform()) {
      toast.info("Premium purchases are only available in the TKPlaylist mobile app.");
      return;
    }

    setIsPurchasing(true);
    try {
      if (!offeringsReady) {
        toast.info("Loading subscription options…", { duration: 4000 });
        const offering = await revenueCatService.loadOfferings();
        setOfferingsReady(!!offering);
        if (!offering) {
          toast.error("Loading subscription options, please try again in a moment.", { duration: 10000 });
          return;
        }
      }

      const success = await onPurchase(selectedPlan);
      console.log('🛒 Purchase result', { success });
      if (success) {
        toast.success("Welcome to Premium! 🎉");
      } else {
        toast.error("Purchase failed or was cancelled.", { duration: 8000 });
      }
    } catch (err: any) {
      console.error('Purchase error:', err);
      toast.error(err?.message || "An error occurred during purchase.", { duration: 20000 });
    } finally {
      setIsPurchasing(false);
    }
  };
  const getProviderIcon = (provider?: string) => {
    if (provider === 'google') {
      return <svg className="h-4 w-4" viewBox="0 0 24 24">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
        </svg>;
    }
    return null;
  };
  const getUserInitials = (name?: string, email?: string) => {
    if (name) {
      return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
    }
    if (email) {
      return email[0].toUpperCase();
    }
    return 'U';
  };
  return <div className="flex-1 overflow-auto p-4 space-y-6" style={{
    paddingTop: 'calc(env(safe-area-inset-top) + 8px)',
    paddingBottom: '6rem'
  }}>
      {/* Header */}
      <div className="glass-tab-header sticky bg-background backdrop-blur-md z-10 pb-4" style={{ top: 'calc(env(safe-area-inset-top) + 4px)' }}>
        <h1 className="text-2xl font-bold mb-1">Settings</h1>
        <p className="text-sm text-muted-foreground">Customize your music experience</p>
      </div>

      <section aria-labelledby="display-mode-heading" className="soundwave-card space-y-3 p-4">
        <h2 id="display-mode-heading" className="text-lg font-semibold">Display mode</h2>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Display mode">
          <Button variant={displayMode === 'classic' ? 'default' : 'outline'} aria-pressed={displayMode === 'classic'} disabled={!displayModeReady} onClick={() => void onDisplayModeChange('classic')} className="h-auto whitespace-normal px-2 py-3 text-sm">Classic</Button>
          <Button variant={displayMode === 'glass' ? 'default' : 'outline'} aria-pressed={displayMode === 'glass'} disabled={!displayModeReady} onClick={() => void onDisplayModeChange('glass')} className="h-auto whitespace-normal px-2 py-3 text-sm">Glass + video</Button>
          <Button variant={displayMode === 'glass-plain' ? 'default' : 'outline'} aria-pressed={displayMode === 'glass-plain'} disabled={!displayModeReady} onClick={() => void onDisplayModeChange('glass-plain')} className="h-auto whitespace-normal px-2 py-3 text-sm">Glass</Button>
        </div>
      </section>

      <section aria-labelledby="accent-color-heading" className="soundwave-card space-y-3 p-4">
        <div className="flex items-center gap-2">
          <Palette className="h-5 w-5 text-primary" aria-hidden="true" />
          <div>
            <h2 id="accent-color-heading" className="text-lg font-semibold">Accent color</h2>
            <p className="text-xs text-muted-foreground">Choose your player highlights</p>
          </div>
        </div>
        <div className="accent-color-grid" role="group" aria-label="Accent color">
          {ACCENT_THEMES.map(theme => <button
            key={theme.id}
            type="button"
            className={`accent-choice accent-choice--${theme.id}`}
            aria-label={`${theme.label} accent`}
            aria-pressed={accentTheme === theme.id}
            disabled={!accentThemeReady}
            onClick={() => void onAccentThemeChange(theme.id)}
          >
            <span className="accent-swatch" aria-hidden="true">
              {accentTheme === theme.id && <Check className="h-4 w-4" />}
            </span>
            <span>{theme.label}</span>
          </button>)}
        </div>
      </section>

      {/* Account Section */}
      <Card className="soundwave-card border-white/10">
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <UserIcon className="h-5 w-5 text-primary" />
            <span>Account</span>
          </CardTitle>
          <CardDescription>
            Manage your account and sign in
          </CardDescription>
        </CardHeader>
        <CardContent>
          {user ? <div className="space-y-4">
              <div className="flex items-center space-x-4 p-4 rounded-lg bg-secondary/30">
                <Avatar className="h-12 w-12">
                  <AvatarImage src={user.user_metadata?.avatar_url} alt={user.user_metadata?.full_name || user.email} />
                  <AvatarFallback className="bg-primary/20 text-primary">
                    {getUserInitials(user.user_metadata?.full_name, user.email)}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-medium truncate">{user.user_metadata?.full_name || 'User'}</p>
                    {userProfile?.is_premium && <Badge className="bg-gradient-to-r from-yellow-500 to-amber-500 text-black border-0">
                        <Crown className="h-3 w-3 mr-1" />
                        Premium
                      </Badge>}
                  </div>
                  <p className="text-sm text-muted-foreground truncate">{user.email}</p>
                  {user.app_metadata?.provider && <div className="flex items-center space-x-1 mt-1">
                      {getProviderIcon(user.app_metadata.provider)}
                      <span className="text-xs text-muted-foreground capitalize">{user.app_metadata.provider}</span>
                    </div>}
                  {userProfile?.is_premium && userProfile.premium_type && <p className="text-xs text-muted-foreground mt-1">
                      {userProfile.premium_type.charAt(0).toUpperCase() + userProfile.premium_type.slice(1)} Plan
                    </p>}
                </div>
              </div>
              
              <Dialog open={isSignOutDialogOpen} onOpenChange={setIsSignOutDialogOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline" className="w-full">
                    <LogOut className="h-4 w-4 mr-2" />
                    Sign Out
                  </Button>
                </DialogTrigger>
                <DialogContent className="bg-card border-white/10 mx-4">
                  <DialogHeader>
                    <DialogTitle>Sign Out</DialogTitle>
                    <DialogDescription className="text-muted-foreground">
                      Are you sure you want to sign out?
                    </DialogDescription>
                  </DialogHeader>
                  <div className="flex flex-col sm:flex-row justify-end gap-2 mt-6">
                    <Button variant="outline" onClick={() => setIsSignOutDialogOpen(false)} className="w-full sm:w-auto">
                      Cancel
                    </Button>
                    <Button onClick={handleSignOut} className="w-full sm:w-auto">
                      Sign Out
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>

              <Dialog open={isDeleteAccountDialogOpen} onOpenChange={setIsDeleteAccountDialogOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline" className="w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive">
                    <Trash2 className="h-4 w-4 mr-2" />
                    Delete My Account
                  </Button>
                </DialogTrigger>
                <DialogContent className="bg-card border-white/10 mx-4">
                  <DialogHeader>
                    <DialogTitle>Delete Account</DialogTitle>
                    <DialogDescription className="text-muted-foreground">
                      This will permanently delete your account and all your data (profile, playlists, preferences). This action cannot be undone.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="flex flex-col sm:flex-row justify-end gap-2 mt-6">
                    <Button variant="outline" onClick={() => setIsDeleteAccountDialogOpen(false)} disabled={isDeletingAccount} className="w-full sm:w-auto">
                      Cancel
                    </Button>
                    <Button onClick={handleDeleteAccount} disabled={isDeletingAccount} className="w-full sm:w-auto bg-destructive text-destructive-foreground hover:bg-destructive/90">
                      {isDeletingAccount ? 'Deleting...' : 'Delete Account'}
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            </div> : <div className="space-y-3">
              <p className="text-sm text-muted-foreground mb-4">Sign in to sync your music across devices</p>

              <Button onClick={handleSignInWithGoogle} disabled={isAuthLoading} variant="outline" className="google-sign-in w-full gap-2.5 px-3 text-sm font-medium">
                <svg aria-hidden="true" className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
                  <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
                </svg>
                Continue with Google
              </Button>


              <Button onClick={handleSignInWithApple} disabled={isAuthLoading} variant="outline" className="w-full bg-black hover:bg-gray-900 text-white border-gray-700">
                <svg className="h-5 w-5 mr-2" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
                </svg>
                Continue with Apple
              </Button>
            </div>}
        </CardContent>
      </Card>

      {/* Premium / Subscription Section */}
      <Card className="soundwave-card border-white/10">
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Crown className="h-5 w-5 text-primary" />
            <span>Subscription</span>
          </CardTitle>
          <CardDescription>
            {isPremium ? "You are a Premium subscriber" : "Manage your subscription"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isPremium ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-4 rounded-lg bg-primary/10 border border-primary/20">
                <Crown className="h-6 w-6 text-primary shrink-0" />
                <div className="flex-1">
                  <p className="font-semibold text-foreground">
                    {daysRemaining !== null
                      ? `Premium — renews in ${daysRemaining} day${daysRemaining > 1 ? 's' : ''}`
                      : 'Premium Active'}
                  </p>
                </div>
                <Badge className="bg-primary/20 text-primary border-primary/30">Premium</Badge>
              </div>

              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  window.open("https://apps.apple.com/account/subscriptions", "_system");
                }}
              >
                Manage / Change plan
              </Button>

              <SubscriptionLegal />
            </div>
          ) : (
            <div className="space-y-4">
              {/* Trial countdown or expired */}
              {daysRemaining !== null && !trialExpired ? (
                <div className="p-4 rounded-lg bg-secondary/30 border border-border/50">
                  <div className="flex items-center gap-2 mb-2">
                    <Clock className="h-4 w-4 text-primary" />
                    <p className="text-sm font-medium text-foreground">Free Trial</p>
                  </div>
                  <p className="text-2xl font-bold text-primary mb-1">
                    {daysRemaining} day{daysRemaining > 1 ? 's' : ''} remaining
                  </p>
                  <Progress value={((30 - daysRemaining) / 30) * 100} className="h-2 mt-2" />
                  <p className="text-xs text-muted-foreground mt-2">
                    Full access during your trial
                  </p>
                </div>
              ) : trialExpired ? (
                <div className="p-4 rounded-lg bg-destructive/10 border border-destructive/20">
                  <p className="text-sm text-foreground font-medium">
                    Your free trial has ended. Subscribe to Premium to continue playing.
                  </p>
                </div>
              ) : null}

              {/* Plan selection */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setSelectedPlan("yearly")}
                  className={`w-full flex items-center justify-between gap-2 p-3 rounded-lg border text-left transition-colors ${
                    selectedPlan === "yearly"
                      ? "border-primary bg-primary/10"
                      : "border-border/50 bg-secondary/20"
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold text-foreground">Yearly</p>
                    <p className="text-xs text-muted-foreground">12 months — best value</p>
                  </div>
                  <p className="text-sm font-semibold text-primary">34,99€ / year</p>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPlan("monthly")}
                  className={`w-full flex items-center justify-between gap-2 p-3 rounded-lg border text-left transition-colors ${
                    selectedPlan === "monthly"
                      ? "border-primary bg-primary/10"
                      : "border-border/50 bg-secondary/20"
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold text-foreground">Monthly</p>
                    <p className="text-xs text-muted-foreground">1 month — flexible</p>
                  </div>
                  <p className="text-sm font-semibold text-primary">3,99€ / month</p>
                </button>
              </div>

              <button
                type="button"
                onClick={handleSubscribeTap}
                disabled={isPurchasing}
                className="native-subscribe-button relative z-20 flex min-h-12 w-full touch-manipulation items-center justify-center gap-2 rounded-md bg-primary px-4 py-3 text-base font-semibold text-primary-foreground shadow-sm active:scale-[0.99] disabled:opacity-50"
                style={{ WebkitAppearance: 'none', appearance: 'none', WebkitTapHighlightColor: 'transparent' }}
              >
                <Crown className="h-5 w-5 mr-2" />
                {isPurchasing
                  ? "Processing…"
                  : !offeringsReady
                    ? "Loading subscription options…"
                    : "Subscribe to Premium"}

              </button>

              <SubscriptionLegal />

              {Capacitor.isNativePlatform() && (
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={async () => {
                    setIsRestoring(true);
                    try {
                      const success = await onRestore();
                      if (success) toast.success("Purchases restored — Premium active!");
                      else toast.info("No previous purchases found.");
                    } catch (err: any) {
                      console.error('Restore error:', err);
                      toast.error(err?.message || "Could not restore purchases.");
                    } finally {
                      setIsRestoring(false);
                    }
                  }}
                  disabled={isRestoring}
                >
                  <RotateCcw className="h-4 w-4 mr-2" />
                  {isRestoring ? "Restoring..." : "Restore Purchases"}
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>




      {/* Storage & Data */}
      <Card className="soundwave-card border-white/10">
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <HardDrive className="h-5 w-5 text-primary" />
            <span>Storage & Data</span>
          </CardTitle>
          <CardDescription>
            Manage your app data and offline storage
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Storage Statistics */}
          <div className="p-4 rounded-lg bg-secondary/30">
            <h4 className="font-medium mb-3">Offline Storage Statistics</h4>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="font-medium text-primary">Tracks</p>
                <p className="text-muted-foreground">{storageInfo.tracks} songs</p>
              </div>
              <div>
                <p className="font-medium text-primary">Playlists</p>
                <p className="text-muted-foreground">{storageInfo.playlists} lists</p>
              </div>
              <div>
                <p className="font-medium text-primary">Audio Files</p>
                <p className="text-muted-foreground">{audioStats.totalFiles} files</p>
              </div>
              <div>
                <p className="font-medium text-primary">Video Files</p>
                <p className="text-muted-foreground">{videoStats.files} files</p>
              </div>
              <div>
                <p className="font-medium text-primary">Storage Used</p>
                <p className="text-muted-foreground">
                  {((audioStats.estimatedSizeMB * 1024 * 1024 + videoStats.bytes) / (1024 * 1024)).toFixed(1)} MB
                </p>
              </div>
            </div>
            <div className="mt-3 p-2 rounded bg-primary/10 border border-primary/20">
              <p className="text-xs text-primary font-medium">
                ✓ All data saved locally for offline access
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between p-4 rounded-lg bg-secondary/30 gap-3">
            <div className="flex-1">
              <h4 className="font-medium">Manage Music Files</h4>
              <p className="text-sm text-muted-foreground">
                View and selectively delete individual songs
              </p>
            </div>
            <Button onClick={() => setIsMusicManagementOpen(true)} variant="outline" size="sm" className="bg-primary/10 border-primary/30 hover:bg-primary/20 w-full sm:w-auto">
              <FileMusic className="h-4 w-4 mr-2" />
              Manage Music
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between p-4 rounded-lg bg-secondary/30 gap-3">
            <div className="flex-1">
              <h4 className="font-medium">Clear All Music</h4>
              <p className="text-sm text-muted-foreground">
                Delete all tracks, keep your 3 playlists empty
              </p>
            </div>
            <Dialog open={isClearMusicDialogOpen} onOpenChange={setIsClearMusicDialogOpen}>
              <DialogTrigger asChild>
                <Button variant="destructive" size="sm" className="w-full sm:w-auto">
                  <Music className="h-4 w-4 mr-2" />
                  Clear Music Files
                </Button>
              </DialogTrigger>
              <DialogContent className="bg-card border-white/10 mx-4">
                <DialogHeader>
                  <DialogTitle>Clear All Tracks</DialogTitle>
                  <DialogDescription className="text-muted-foreground">
                    This will delete all tracks but keep your 3 playlists (empty). Are you sure?
                  </DialogDescription>
                </DialogHeader>
                <div className="flex flex-col sm:flex-row justify-end gap-2 mt-6">
                  <Button variant="outline" onClick={() => setIsClearMusicDialogOpen(false)} className="w-full sm:w-auto">
                    Cancel
                  </Button>
                  <Button variant="destructive" onClick={handleClearMusicFiles} className="bg-red-600 hover:bg-red-700 text-white w-full sm:w-auto">
                    Yes
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>

        </CardContent>
      </Card>

      {/* Music Management Dialog */}
      <MusicManagementDialog isOpen={isMusicManagementOpen} onClose={() => setIsMusicManagementOpen(false)} tracks={tracks} onDeleteTrack={handleDeleteIndividualTrack} likedTracks={likedTracks} onToggleLike={onToggleLike} onRenameTrack={onRenameTrack} />

      {/* Support */}
      <div className="pt-2 pb-4 text-center">
        <p className="text-sm text-muted-foreground/60">Contact us: tkplaylist.suport@gmail.com</p>
      </div>
    </div>;
};