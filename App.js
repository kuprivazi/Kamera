import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Image,
  Alert,
  SafeAreaView,
  PanResponder,
  Dimensions,
  Platform,
  StatusBar as RNStatusBar,
  Modal,
  TextInput,
  Switch,
  ScrollView,
  KeyboardAvoidingView,
  Animated,
} from 'react-native';
import {
  CameraView,
  useCameraPermissions,
  useMicrophonePermissions,
} from 'expo-camera';
import * as MediaLibrary from 'expo-media-library';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { captureRef } from 'react-native-view-shot';
import { StatusBar } from 'expo-status-bar';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SLIDER_HEIGHT = 72;
const DRAG_SENSITIVITY = 145;
const SETTINGS_KEY = '@kamera_settings_v2';

const RESOLUTION_MAP = {
  high: { label: 'Tinggi', quality: 0.95, videoQuality: '1080p' },
  medium: { label: 'Medium', quality: 0.78, videoQuality: '720p' },
  low: { label: 'Low', quality: 0.55, videoQuality: '480p' },
};

const ASPECT_OPTIONS = [
  { id: '4:3', label: '4:3' },
  { id: '16:9', label: '16:9' },
  { id: '1:1', label: '1:1' },
  { id: 'FULL', label: 'Penuh' },
];

const toTitleCase = (str) => {
  if (!str) return '';
  return str
    .replace(/^[.,\s-]+|[.,\s-]+$/g, '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (word === 'gg.' || word === 'gg') return 'Gg.';
      if (word === 'kec.' || word === 'kec') return 'Kec.';
      if (word === 'kel.' || word === 'kel') return 'Kel.';
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
};

const cleanSegment = (text) => {
  if (!text) return '';
  const cleaned = text
    .replace(/\b(unnamed road|jalan tanpa nama)\b/gi, '')
    .replace(/^[.,\s-]+|[.,\s-]+$/g, '')
    .trim();
  if (!cleaned || /^[0-9.,\s-]+$/.test(cleaned)) return '';
  return cleaned;
};

const formatMinimalLocation = (geo) => {
  if (!geo) return '';

  let gang = '';
  let desaKelurahan = '';
  let kecamatan = '';

  const streetRaw = cleanSegment(geo.street || geo.name || '');
  if (/\b(gg\.?|gang)\b/i.test(streetRaw)) {
    gang = cleanSegment(streetRaw.replace(/\bno\.?\s*\d+[a-z0-9-]*/gi, ''));
  }

  if (geo.formattedAddress) {
    const parts = geo.formattedAddress
      .split(',')
      .map((p) => cleanSegment(p))
      .filter(
        (p) =>
          p &&
          !/^indonesia$/i.test(p) &&
          !/^\d{5}$/.test(p) &&
          !/\b(kabupaten|kab\.?|kota|provinsi|jawa|sumatera|kalimantan|sulawesi|bali|papua)\b/i.test(p)
      );

    const gangIdx = parts.findIndex((p) => /\b(gg\.?|gang)\b/i.test(p));
    if (gangIdx !== -1 && !gang) {
      gang = cleanSegment(parts[gangIdx].replace(/\bno\.?\s*\d+[a-z0-9-]*/gi, ''));
    }

    const kecIdx = parts.findIndex((p) => /\b(kec\.?|kecamatan)\b/i.test(p));
    if (kecIdx !== -1) {
      kecamatan = cleanSegment(parts[kecIdx].replace(/\b(kec\.?|kecamatan)\b/gi, ''));
      if (kecIdx > 0) {
        const candidate = parts[kecIdx - 1];
        if (!/\b(gg\.?|gang|jl\.?|jalan)\b/i.test(candidate)) {
          desaKelurahan = cleanSegment(
            candidate.replace(/\b(desa|kel\.?|kelurahan)\b/gi, '')
          );
        }
      }
    }
  }

  if (!kecamatan) {
    kecamatan = cleanSegment(
      (geo.district || geo.city || '').replace(/\b(kec\.?|kecamatan)\b/gi, '')
    );
  }

  if (!desaKelurahan && geo.district) {
    const distClean = cleanSegment(
      geo.district.replace(/\b(desa|kel\.?|kelurahan|kec\.?|kecamatan)\b/gi, '')
    );
    if (distClean && distClean.toLowerCase() !== kecamatan.toLowerCase()) {
      desaKelurahan = distClean;
    }
  }

  const primaryArea = toTitleCase(gang || desaKelurahan);
  const kecFormatted = toTitleCase(kecamatan);

  if (primaryArea && kecFormatted) {
    if (primaryArea.toLowerCase() === kecFormatted.toLowerCase()) {
      return kecFormatted;
    }
    return `${primaryArea}, ${kecFormatted}`;
  }

  return primaryArea || kecFormatted || toTitleCase(cleanSegment(geo.city || geo.subregion || ''));
};

const sliderToCameraZoom = (sliderPos) => {
  const clamped = Math.min(1, Math.max(0, sliderPos));
  return Math.pow(clamped, 1.85);
};

const formatDuration = (sec) => {
  const mins = Math.floor(sec / 60);
  const secs = sec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const FocusIcon = ({ active }) => {
  const color = active ? '#facc15' : '#a1a1aa';
  return (
    <View style={styles.miniIconBox}>
      <View style={[styles.focusCornerTL, { borderColor: color }]} />
      <View style={[styles.focusCornerTR, { borderColor: color }]} />
      <View style={[styles.focusCornerBL, { borderColor: color }]} />
      <View style={[styles.focusCornerBR, { borderColor: color }]} />
      <View style={[styles.focusCenterDot, { backgroundColor: color }]} />
    </View>
  );
};

const ZoomIcon = ({ active }) => {
  const color = active ? '#facc15' : '#a1a1aa';
  return (
    <View style={styles.miniIconBox}>
      <View style={[styles.zoomLensCircle, { borderColor: color }]}>
        <View style={[styles.zoomPlusH, { backgroundColor: color }]} />
        <View style={[styles.zoomPlusV, { backgroundColor: color }]} />
      </View>
      <View style={[styles.zoomHandle, { backgroundColor: color }]} />
    </View>
  );
};

const FlipIcon = () => (
  <View style={styles.flipIconBox}>
    <View style={styles.flipArc} />
    <View style={styles.flipDot} />
  </View>
);

export default function App() {
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();
  const [mediaPermission, requestMediaPermission] = MediaLibrary.usePermissions({
    writeOnly: true,
  });

  // Mode kamera: 'picture' (FOTO) | 'video' (VIDEO)
  const [cameraMode, setCameraMode] = useState('picture');
  const [facing, setFacing] = useState('back');
  const [flash, setFlash] = useState('off');
  const [aspectRatio, setAspectRatio] = useState('4:3');
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [countdown, setCountdown] = useState(null);
  const [isCameraReady, setIsCameraReady] = useState(false);

  // Slider kanan: Zoom (0.0 - 1.0) & Slider kiri: Focus (0.0 - 1.0)
  const [zoomPos, setZoomPos] = useState(0);
  const [focusPos, setFocusPos] = useState(0);
  const [autofocusMode, setAutofocusMode] = useState('on');
  const [focusPoint, setFocusPoint] = useState(null);

  // Status perekaman video & notifikasi singkat
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [statusToast, setStatusToast] = useState('');

  // Pengaturan kamera & watermark
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [resolution, setResolution] = useState('high'); // 'high' | 'medium' | 'low'
  const [autoSave, setAutoSave] = useState(true);
  const [enableNameWatermark, setEnableNameWatermark] = useState(false);
  const [customName, setCustomName] = useState('');
  const [enableLocationWatermark, setEnableLocationWatermark] = useState(false);
  const [locationText, setLocationText] = useState('');
  const [loadingLocation, setLoadingLocation] = useState(false);

  // Proses penyimpanan otomatis & pratinjau galeri
  const [pendingWatermarkPhoto, setPendingWatermarkPhoto] = useState(null);
  const [manualPreviewPhoto, setManualPreviewPhoto] = useState(null);
  const [lastSavedUri, setLastSavedUri] = useState(null);
  const [galleryPreviewUri, setGalleryPreviewUri] = useState(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const cameraRef = useRef(null);
  const offscreenShotRef = useRef(null);
  const manualShotRef = useRef(null);

  // Refs Zoom & Focus
  const currentZoomRef = useRef(0);
  const startZoomRef = useRef(0);
  const zoomRafRef = useRef(null);

  const currentFocusRef = useRef(0);
  const startFocusRef = useRef(0);
  const focusRafRef = useRef(null);
  const lastFocusStepRef = useRef(0);
  const refocusPulseTimeoutRef = useRef(null);

  // Refs state terbaru untuk PanResponder agar tidak stale
  const shutterTranslateX = useRef(new Animated.Value(0)).current;
  const cameraModeRef = useRef('picture');
  const isRecordingRef = useRef(false);
  const isCapturingRef = useRef(false);
  const timerSecondsRef = useRef(0);
  const countdownRef = useRef(null);
  const resolutionRef = useRef('high');
  const autoSaveRef = useRef(true);
  const hasWatermarkRef = useRef(false);

  const countdownIntervalRef = useRef(null);
  const recordIntervalRef = useRef(null);
  const toastTimeoutRef = useRef(null);

  const hasActiveWatermark =
    (enableNameWatermark && customName.trim().length > 0) ||
    (enableLocationWatermark && locationText.trim().length > 0);

  useEffect(() => {
    currentZoomRef.current = zoomPos;
  }, [zoomPos]);

  useEffect(() => {
    currentFocusRef.current = focusPos;
  }, [focusPos]);

  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    isCapturingRef.current = isCapturing;
  }, [isCapturing]);

  useEffect(() => {
    timerSecondsRef.current = timerSeconds;
  }, [timerSeconds]);

  useEffect(() => {
    countdownRef.current = countdown;
  }, [countdown]);

  useEffect(() => {
    resolutionRef.current = resolution;
  }, [resolution]);

  useEffect(() => {
    autoSaveRef.current = autoSave;
  }, [autoSave]);

  useEffect(() => {
    hasWatermarkRef.current = hasActiveWatermark;
  }, [hasActiveWatermark]);

  const showToast = (msg) => {
    setStatusToast(msg);
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = setTimeout(() => {
      setStatusToast('');
    }, 1800);
  };

  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(SETTINGS_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (typeof parsed.showGrid === 'boolean') setShowGrid(parsed.showGrid);
          if (parsed.resolution && RESOLUTION_MAP[parsed.resolution]) {
            setResolution(parsed.resolution);
          }
          if (typeof parsed.aspectRatio === 'string') setAspectRatio(parsed.aspectRatio);
          if (typeof parsed.autoSave === 'boolean') setAutoSave(parsed.autoSave);
          if (typeof parsed.enableNameWatermark === 'boolean') {
            setEnableNameWatermark(parsed.enableNameWatermark);
          }
          if (typeof parsed.customName === 'string') setCustomName(parsed.customName);
          if (typeof parsed.enableLocationWatermark === 'boolean') {
            setEnableLocationWatermark(parsed.enableLocationWatermark);
            if (parsed.enableLocationWatermark) {
              fetchMinimalLocation();
            }
          }
        }
      } catch (e) {
        // Abaikan jika penyimpanan belum terisi
      }
    })();

    return () => {
      if (zoomRafRef.current) cancelAnimationFrame(zoomRafRef.current);
      if (focusRafRef.current) cancelAnimationFrame(focusRafRef.current);
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
      if (recordIntervalRef.current) clearInterval(recordIntervalRef.current);
      if (refocusPulseTimeoutRef.current) clearTimeout(refocusPulseTimeoutRef.current);
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    const data = {
      showGrid,
      resolution,
      aspectRatio,
      autoSave,
      enableNameWatermark,
      customName,
      enableLocationWatermark,
    };
    AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(data)).catch(() => {});
  }, [
    showGrid,
    resolution,
    aspectRatio,
    autoSave,
    enableNameWatermark,
    customName,
    enableLocationWatermark,
  ]);

  const ensureGalleryPermission = async () => {
    if (mediaPermission?.granted) return true;
    try {
      const res = await MediaLibrary.requestPermissionsAsync(true);
      return !!res?.granted;
    } catch (e) {
      return false;
    }
  };

  const fetchMinimalLocation = async () => {
    setLoadingLocation(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Izin Lokasi', 'Aktifkan izin lokasi untuk menampilkan nama wilayah.');
        setEnableLocationWatermark(false);
        setLoadingLocation(false);
        return;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const geos = await Location.reverseGeocodeAsync({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      });

      if (geos && geos.length > 0) {
        setLocationText(formatMinimalLocation(geos[0]));
      }
    } catch (error) {
      Alert.alert('Lokasi Gagal', 'Pastikan GPS perangkat dalam keadaan aktif.');
    } finally {
      setLoadingLocation(false);
    }
  };

  const handleToggleLocationWatermark = (value) => {
    setEnableLocationWatermark(value);
    if (value) {
      fetchMinimalLocation();
    }
  };

  const applyFocusStep = (nextPos) => {
    if (nextPos <= 0.02) {
      setAutofocusMode('on');
      lastFocusStepRef.current = 0;
      return;
    }

    const step = Math.round(nextPos * 10);
    if (step !== lastFocusStepRef.current) {
      lastFocusStepRef.current = step;
      setAutofocusMode('on');
      if (refocusPulseTimeoutRef.current) clearTimeout(refocusPulseTimeoutRef.current);
      refocusPulseTimeoutRef.current = setTimeout(() => {
        setAutofocusMode('off');
      }, 240);
    }
  };

  // Gestur tarik vertikal Focus (kiri)
  const focusPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        startFocusRef.current = currentFocusRef.current;
      },
      onPanResponderMove: (_, gestureState) => {
        const delta = -gestureState.dy / DRAG_SENSITIVITY;
        const nextPos = Math.min(1, Math.max(0, startFocusRef.current + delta));
        currentFocusRef.current = nextPos;
        applyFocusStep(nextPos);

        if (!focusRafRef.current) {
          focusRafRef.current = requestAnimationFrame(() => {
            setFocusPos(currentFocusRef.current);
            focusRafRef.current = null;
          });
        }
      },
      onPanResponderRelease: () => {
        setFocusPos(currentFocusRef.current);
      },
    })
  ).current;

  // Gestur tarik vertikal Zoom (kanan)
  const zoomPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        startZoomRef.current = currentZoomRef.current;
      },
      onPanResponderMove: (_, gestureState) => {
        const delta = -gestureState.dy / DRAG_SENSITIVITY;
        const nextPos = Math.min(1, Math.max(0, startZoomRef.current + delta));
        currentZoomRef.current = nextPos;

        if (!zoomRafRef.current) {
          zoomRafRef.current = requestAnimationFrame(() => {
            setZoomPos(currentZoomRef.current);
            zoomRafRef.current = null;
          });
        }
      },
      onPanResponderRelease: () => {
        setZoomPos(currentZoomRef.current);
      },
    })
  ).current;

  const switchCameraMode = async (targetMode) => {
    if (isRecordingRef.current || isCapturingRef.current) return;
    if (cameraModeRef.current === targetMode) return;

    if (targetMode === 'video' && !micPermission?.granted) {
      await requestMicPermission().catch(() => {});
    }

    setIsCameraReady(false);
    setCameraMode(targetMode);
    showToast(targetMode === 'video' ? 'Mode Video' : 'Mode Foto');
  };

  // Gestur tarik kanan-kiri pada tombol Shutter untuk pindah mode Foto <-> Video
  const shutterPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: (_, gestureState) => {
        if (isRecordingRef.current) return;
        const clampedX = Math.max(-28, Math.min(28, gestureState.dx));
        shutterTranslateX.setValue(clampedX);
      },
      onPanResponderRelease: (_, gestureState) => {
        Animated.spring(shutterTranslateX, {
          toValue: 0,
          useNativeDriver: true,
          bounciness: 8,
        }).start();

        if (isRecordingRef.current) {
          stopVideoRecording();
          return;
        }

        if (gestureState.dx > 20) {
          switchCameraMode('video');
        } else if (gestureState.dx < -20) {
          switchCameraMode('picture');
        } else if (Math.abs(gestureState.dx) < 10 && Math.abs(gestureState.dy) < 10) {
          handleShutterAction();
        }
      },
    })
  ).current;

  if (!cameraPermission) {
    return <View style={styles.container} />;
  }

  if (!cameraPermission.granted) {
    return (
      <SafeAreaView style={styles.permissionContainer}>
        <StatusBar style="light" />
        <Text style={styles.permissionTitle}>Akses Kamera Diperlukan</Text>
        <Text style={styles.permissionText}>
          Izinkan aplikasi mengakses kamera untuk mulai memotret dan merekam.
        </Text>
        <TouchableOpacity style={styles.primaryButton} onPress={requestCameraPermission}>
          <Text style={styles.buttonTextDark}>Aktifkan Kamera</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const toggleFacing = () => {
    if (isRecording) return;
    setIsCameraReady(false);
    setFacing((prev) => (prev === 'back' ? 'front' : 'back'));
    currentZoomRef.current = 0;
    setZoomPos(0);
  };

  const toggleFlash = () => {
    setFlash((prev) => (prev === 'off' ? 'auto' : prev === 'auto' ? 'on' : 'off'));
  };

  const cycleAspectRatio = () => {
    if (isRecording) return;
    const order = ['4:3', '16:9', '1:1', 'FULL'];
    const idx = order.indexOf(aspectRatio);
    setAspectRatio(order[(idx + 1) % order.length]);
  };

  const toggleTimer = () => {
    if (isRecording) return;
    setTimerSeconds((prev) => (prev === 0 ? 3 : prev === 3 ? 10 : 0));
  };

  const handleViewfinderTap = (event) => {
    const { locationX, locationY } = event.nativeEvent;
    setFocusPoint({ x: locationX, y: locationY });
    setAutofocusMode('on');

    if (currentFocusRef.current > 0.02) {
      if (refocusPulseTimeoutRef.current) clearTimeout(refocusPulseTimeoutRef.current);
      refocusPulseTimeoutRef.current = setTimeout(() => {
        setAutofocusMode('off');
      }, 300);
    }

    setTimeout(() => {
      setFocusPoint(null);
    }, 900);
  };

  // Simpan langsung file ke galeri
  const commitFileToGallery = async (uri) => {
    try {
      const granted = await ensureGalleryPermission();
      if (!granted) {
        Alert.alert('Izin Galeri', 'Aktifkan izin media/galeri di pengaturan HP Anda.');
        return;
      }
      await MediaLibrary.saveToLibraryAsync(uri);
      setLastSavedUri(uri);
      showToast('Tersimpan ke galeri');
    } catch (error) {
      Alert.alert('Gagal Menyimpan', 'Tidak dapat menyimpan foto ke galeri.');
    }
  };

  // Dipanggil setelah gambar pada compositor offscreen selesai di-load
  const handleOffscreenImageLoaded = () => {
    if (!pendingWatermarkPhoto) return;
    const rawUri = pendingWatermarkPhoto.uri;
    const q = RESOLUTION_MAP[resolutionRef.current]?.quality ?? 0.9;

    setTimeout(async () => {
      try {
        if (offscreenShotRef.current) {
          const stampedUri = await captureRef(offscreenShotRef, {
            format: 'jpg',
            quality: q,
            result: 'tmpfile',
          });
          await commitFileToGallery(stampedUri);
        } else {
          await commitFileToGallery(rawUri);
        }
      } catch (e) {
        await commitFileToGallery(rawUri);
      } finally {
        setPendingWatermarkPhoto(null);
      }
    }, 120);
  };

  const captureNow = async () => {
    if (!cameraRef.current || isCapturingRef.current) return;
    setIsCapturing(true);
    const activeQuality = RESOLUTION_MAP[resolutionRef.current]?.quality ?? 0.9;

    try {
      let photo;
      try {
        photo = await cameraRef.current.takePictureAsync({
          quality: activeQuality,
        });
      } catch (firstErr) {
        photo = await cameraRef.current.takePictureAsync({
          quality: activeQuality,
          skipProcessing: true,
        });
      }

      if (photo && photo.uri) {
        const captured = {
          uri: photo.uri,
          width: photo.width || 3000,
          height: photo.height || 4000,
        };

        if (autoSaveRef.current) {
          if (hasWatermarkRef.current) {
            setPendingWatermarkPhoto(captured);
          } else {
            await commitFileToGallery(captured.uri);
          }
        } else {
          setManualPreviewPhoto(captured);
        }
      }
    } catch (error) {
      Alert.alert('Gagal Memotret', 'Kamera belum siap, silakan coba kembali.');
    } finally {
      setIsCapturing(false);
    }
  };

  const startVideoRecording = async () => {
    if (!cameraRef.current || isRecordingRef.current) return;
    try {
      setIsRecording(true);
      setRecordSeconds(0);

      recordIntervalRef.current = setInterval(() => {
        setRecordSeconds((prev) => prev + 1);
      }, 1000);

      const video = await cameraRef.current.recordAsync({
        maxDuration: 600,
      });

      if (recordIntervalRef.current) {
        clearInterval(recordIntervalRef.current);
        recordIntervalRef.current = null;
      }
      setIsRecording(false);

      if (video && video.uri) {
        await commitFileToGallery(video.uri);
      }
    } catch (error) {
      if (recordIntervalRef.current) {
        clearInterval(recordIntervalRef.current);
        recordIntervalRef.current = null;
      }
      setIsRecording(false);
      Alert.alert('Gagal Merekam', 'Perangkat tidak dapat memulai perekaman video.');
    }
  };

  const stopVideoRecording = () => {
    if (!cameraRef.current || !isRecordingRef.current) return;
    try {
      cameraRef.current.stopRecording();
    } catch (e) {
      setIsRecording(false);
    }
  };

  const handleShutterAction = () => {
    if (cameraModeRef.current === 'video') {
      if (isRecordingRef.current) {
        stopVideoRecording();
      } else {
        startVideoRecording();
      }
      return;
    }

    if (countdownRef.current !== null) {
      clearInterval(countdownIntervalRef.current);
      setCountdown(null);
      return;
    }

    const delay = timerSecondsRef.current;
    if (delay === 0) {
      captureNow();
      return;
    }

    let remaining = delay;
    setCountdown(remaining);
    countdownIntervalRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(countdownIntervalRef.current);
        setCountdown(null);
        captureNow();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  };

  const saveManualPhoto = async () => {
    if (!manualPreviewPhoto || isSaving) return;
    setIsSaving(true);
    try {
      let finalUri = manualPreviewPhoto.uri;
      if (hasActiveWatermark && manualShotRef.current) {
        try {
          finalUri = await captureRef(manualShotRef, {
            format: 'jpg',
            quality: RESOLUTION_MAP[resolution]?.quality ?? 0.9,
            result: 'tmpfile',
          });
        } catch (e) {
          finalUri = manualPreviewPhoto.uri;
        }
      }
      await commitFileToGallery(finalUri);
      setManualPreviewPhoto(null);
    } finally {
      setIsSaving(false);
    }
  };

  const getCameraFrameStyle = () => {
    if (cameraMode === 'video' || aspectRatio === '16:9') {
      return { width: SCREEN_WIDTH, height: (SCREEN_WIDTH * 16) / 9 };
    }
    if (aspectRatio === '1:1') {
      return { width: SCREEN_WIDTH, height: SCREEN_WIDTH };
    }
    if (aspectRatio === '4:3') {
      return { width: SCREEN_WIDTH, height: (SCREEN_WIDTH * 4) / 3 };
    }
    return { flex: 1, width: SCREEN_WIDTH };
  };

  const cameraZoomValue = sliderToCameraZoom(zoomPos);
  const displayZoom = (1 + cameraZoomValue * 7).toFixed(1);
  const displayFocus = focusPos <= 0.02 ? 'AF' : `${Math.max(1, Math.round(focusPos * 10))}`;
  const currentRatioObj = ASPECT_OPTIONS.find((item) => item.id === aspectRatio) || ASPECT_OPTIONS[0];

  const renderWatermarkOverlay = () => {
    if (!hasActiveWatermark) return null;
    return (
      <View style={styles.watermarkContainer} pointerEvents="none">
        {enableNameWatermark && customName.trim().length > 0 && (
          <Text style={styles.watermarkNameText}>{customName.trim()}</Text>
        )}
        {enableLocationWatermark && locationText.trim().length > 0 && (
          <Text style={styles.watermarkLocationText}>{locationText.trim()}</Text>
        )}
      </View>
    );
  };

  // Mode pratinjau manual (hanya tampil jika Auto Save dimatikan di pengaturan)
  if (manualPreviewPhoto) {
    const imgRatio = manualPreviewPhoto.width / manualPreviewPhoto.height;
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <View style={styles.previewStage}>
          <View
            ref={manualShotRef}
            collapsable={false}
            style={[styles.shotWrapper, { aspectRatio: imgRatio }]}
          >
            <Image source={{ uri: manualPreviewPhoto.uri }} style={styles.shotImage} />
            {renderWatermarkOverlay()}
          </View>
        </View>

        <View style={styles.previewControls}>
          <TouchableOpacity
            style={styles.secondaryButton}
            disabled={isSaving}
            onPress={() => setManualPreviewPhoto(null)}
          >
            <Text style={styles.buttonTextLight}>Ulangi</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.primaryButton}
            disabled={isSaving}
            onPress={saveManualPhoto}
          >
            <Text style={styles.buttonTextDark}>
              {isSaving ? 'Menyimpan...' : 'Simpan'}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // Pratinjau foto terakhir dari lingkaran galeri kiri bawah
  if (galleryPreviewUri) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <Image source={{ uri: galleryPreviewUri }} style={styles.fullPreviewImage} />
        <View style={styles.previewControls}>
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => setGalleryPreviewUri(null)}
          >
            <Text style={styles.buttonTextLight}>Tutup</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {/* Compositor watermark tersembunyi untuk Auto-Save tanpa layar konfirmasi */}
      {pendingWatermarkPhoto && (
        <View
          ref={offscreenShotRef}
          collapsable={false}
          pointerEvents="none"
          style={[
            styles.offscreenCompositor,
            {
              width: SCREEN_WIDTH,
              height:
                (SCREEN_WIDTH * pendingWatermarkPhoto.height) /
                pendingWatermarkPhoto.width,
            },
          ]}
        >
          <Image
            source={{ uri: pendingWatermarkPhoto.uri }}
            style={styles.shotImage}
            onLoad={handleOffscreenImageLoaded}
          />
          {renderWatermarkOverlay()}
        </View>
      )}

      {/* Area Viewfinder */}
      <View style={styles.viewfinderWrapper}>
        <View
          style={[styles.cameraFrame, getCameraFrameStyle()]}
          onTouchEnd={handleViewfinderTap}
        >
          <CameraView
            key={`cam-${facing}-${cameraMode}`}
            ref={cameraRef}
            mode={cameraMode}
            style={styles.camera}
            facing={facing}
            flash={flash}
            zoom={cameraZoomValue}
            autofocus={autofocusMode}
            mute={!micPermission?.granted}
            videoQuality={RESOLUTION_MAP[resolution]?.videoQuality || '1080p'}
            onCameraReady={() => setIsCameraReady(true)}
          />

          {showGrid && (
            <View style={styles.gridOverlay} pointerEvents="none">
              <View style={[styles.gridLineH, { top: '33.33%' }]} />
              <View style={[styles.gridLineH, { top: '66.66%' }]} />
              <View style={[styles.gridLineV, { left: '33.33%' }]} />
              <View style={[styles.gridLineV, { left: '66.66%' }]} />
            </View>
          )}

          {focusPoint && (
            <View
              pointerEvents="none"
              style={[
                styles.focusBox,
                { left: focusPoint.x - 26, top: focusPoint.y - 26 },
              ]}
            />
          )}

          {countdown !== null && (
            <View style={styles.countdownOverlay} pointerEvents="none">
              <Text style={styles.countdownText}>{countdown}</Text>
            </View>
          )}

          {renderWatermarkOverlay()}
        </View>
      </View>

      {/* Bar Kontrol Atas Minimalis */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={[styles.topPill, flash !== 'off' && styles.topPillActive]}
          onPress={toggleFlash}
        >
          <Text style={[styles.topPillText, flash !== 'off' && styles.topPillTextActive]}>
            Flash {flash.toUpperCase()}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.topPill} onPress={cycleAspectRatio}>
          <Text style={styles.topPillText}>
            {cameraMode === 'video' ? '16:9' : currentRatioObj.label}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.topPill, timerSeconds > 0 && styles.topPillActive]}
          onPress={toggleTimer}
        >
          <Text style={[styles.topPillText, timerSeconds > 0 && styles.topPillTextActive]}>
            {timerSeconds === 0 ? 'Timer' : `${timerSeconds}d`}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.topPill, hasActiveWatermark && styles.topPillActive]}
          onPress={() => setSettingsVisible(true)}
        >
          <Text style={[styles.topPillText, hasActiveWatermark && styles.topPillTextActive]}>
            ⚙ Setelan
          </Text>
        </TouchableOpacity>
      </View>

      {/* Indikator Durasi Rekaman Video / Toast Simpan Otomatis */}
      {isRecording ? (
        <View style={styles.recordBadge}>
          <View style={styles.recordDot} />
          <Text style={styles.recordTimerText}>{formatDuration(recordSeconds)}</Text>
        </View>
      ) : statusToast ? (
        <View style={styles.toastBadge}>
          <Text style={styles.toastText}>{statusToast}</Text>
        </View>
      ) : null}

      {/* Panel Bawah Ultra-Minimalis */}
      <View style={styles.bottomDock}>
        <View style={styles.modeSelectorRow}>
          <TouchableOpacity
            onPress={() => switchCameraMode('picture')}
            hitSlop={{ top: 6, bottom: 6, left: 12, right: 8 }}
          >
            <Text
              style={[
                styles.modeLabel,
                cameraMode === 'picture' && styles.modeLabelActive,
              ]}
            >
              FOTO
            </Text>
          </TouchableOpacity>

          <View style={styles.modeDotDivider} />

          <TouchableOpacity
            onPress={() => switchCameraMode('video')}
            hitSlop={{ top: 6, bottom: 6, left: 8, right: 12 }}
          >
            <Text
              style={[
                styles.modeLabel,
                cameraMode === 'video' && styles.modeLabelVideoActive,
              ]}
            >
              VIDEO
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.controlsRow}>
          {/* 1. Lingkaran Galeri Mini */}
          <TouchableOpacity
            style={styles.galleryThumb}
            disabled={!lastSavedUri}
            onPress={() => lastSavedUri && setGalleryPreviewUri(lastSavedUri)}
          >
            {lastSavedUri ? (
              <Image source={{ uri: lastSavedUri }} style={styles.galleryThumbImage} />
            ) : (
              <View style={styles.galleryEmptyDot} />
            )}
          </TouchableOpacity>

          {/* 2. Pengatur Focus Vertikal Ringkas (kiri Shutter) */}
          <View style={styles.verticalSliderCol}>
            <TouchableOpacity
              onPress={() => {
                currentFocusRef.current = 0;
                setFocusPos(0);
                setAutofocusMode('on');
              }}
              hitSlop={{ top: 4, bottom: 4, left: 8, right: 8 }}
            >
              <Text
                style={[
                  styles.sliderTopValue,
                  focusPos > 0.02 && styles.sliderTopValueActive,
                ]}
              >
                {displayFocus}
              </Text>
            </TouchableOpacity>

            <View
              style={styles.sliderTouchArea}
              {...focusPanResponder.panHandlers}
            >
              <View style={styles.sliderTrack}>
                <View
                  style={[
                    styles.sliderFill,
                    { height: `${Math.max(4, focusPos * 100)}%` },
                  ]}
                />
                <View
                  style={[
                    styles.sliderThumb,
                    { bottom: `${focusPos * 84}%` },
                  ]}
                />
              </View>
            </View>

            <FocusIcon active={focusPos > 0.02} />
          </View>

          {/* 3. Tombol Shutter Minimalis (Geser Kanan-Kiri: Foto <-> Video) */}
          <View style={styles.shutterSlot}>
            <Animated.View
              {...shutterPanResponder.panHandlers}
              style={[
                styles.shutterOuter,
                !isCameraReady && { opacity: 0.6 },
                { transform: [{ translateX: shutterTranslateX }] },
              ]}
            >
              <View
                style={[
                  styles.shutterInner,
                  cameraMode === 'video' && styles.shutterInnerVideo,
                  isRecording && styles.shutterInnerRecording,
                  countdown !== null && styles.shutterInnerCancel,
                ]}
              />
            </Animated.View>
          </View>

          {/* 4. Pengatur Zoom Vertikal Ringkas (kanan Shutter) */}
          <View style={styles.verticalSliderCol}>
            <TouchableOpacity
              onPress={() => {
                currentZoomRef.current = 0;
                setZoomPos(0);
              }}
              hitSlop={{ top: 4, bottom: 4, left: 8, right: 8 }}
            >
              <Text
                style={[
                  styles.sliderTopValue,
                  zoomPos > 0.02 && styles.sliderTopValueActive,
                ]}
              >
                {displayZoom}x
              </Text>
            </TouchableOpacity>

            <View
              style={styles.sliderTouchArea}
              {...zoomPanResponder.panHandlers}
            >
              <View style={styles.sliderTrack}>
                <View
                  style={[
                    styles.sliderFill,
                    { height: `${Math.max(4, zoomPos * 100)}%` },
                  ]}
                />
                <View
                  style={[
                    styles.sliderThumb,
                    { bottom: `${zoomPos * 84}%` },
                  ]}
                />
              </View>
            </View>

            <ZoomIcon active={zoomPos > 0.02} />
          </View>

          {/* 5. Tombol Balik Kamera */}
          <TouchableOpacity
            style={styles.flipCircleBtn}
            onPress={toggleFacing}
            disabled={isRecording}
          >
            <FlipIcon />
          </TouchableOpacity>
        </View>
      </View>

      {/* Modal Pengaturan Kamera */}
      <Modal
        visible={settingsVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setSettingsVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Pengaturan Kamera</Text>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={() => setSettingsVisible(false)}
              >
                <Text style={styles.closeBtnText}>Selesai</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Kategori 1: Resolusi & Rasio Gambar */}
              <Text style={styles.sectionLabel}>RESOLUSI & RASIO GAMBAR</Text>
              <View style={styles.cardGroup}>
                <View style={styles.blockRow}>
                  <Text style={styles.settingTitle}>Resolusi Gambar</Text>
                  <Text style={styles.settingDesc}>
                    Atur ketajaman dan ukuran penyimpanan file
                  </Text>
                  <View style={styles.segmentRow}>
                    {(['high', 'medium', 'low']).map((key) => {
                      const active = resolution === key;
                      return (
                        <TouchableOpacity
                          key={key}
                          style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                          onPress={() => setResolution(key)}
                        >
                          <Text
                            style={[
                              styles.segmentText,
                              active && styles.segmentTextActive,
                            ]}
                          >
                            {RESOLUTION_MAP[key].label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.divider} />

                <View style={styles.blockRow}>
                  <Text style={styles.settingTitle}>Rasio Gambar</Text>
                  <Text style={styles.settingDesc}>
                    Proporsi bingkai foto saat memotret
                  </Text>
                  <View style={styles.segmentRow}>
                    {ASPECT_OPTIONS.map((item) => {
                      const active = aspectRatio === item.id;
                      return (
                        <TouchableOpacity
                          key={item.id}
                          style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                          onPress={() => setAspectRatio(item.id)}
                        >
                          <Text
                            style={[
                              styles.segmentText,
                              active && styles.segmentTextActive,
                            ]}
                          >
                            {item.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              </View>

              {/* Kategori 2: Pengaturan Umum */}
              <Text style={styles.sectionLabel}>KAMERA UMUM</Text>
              <View style={styles.cardGroup}>
                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Simpan Otomatis ke Galeri</Text>
                    <Text style={styles.settingDesc}>
                      Langsung menyimpan foto tanpa layar konfirmasi
                    </Text>
                  </View>
                  <Switch
                    value={autoSave}
                    onValueChange={setAutoSave}
                    trackColor={{ false: '#3f3f46', true: '#ca8a04' }}
                    thumbColor={autoSave ? '#facc15' : '#a1a1aa'}
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Garis Bantu Grid 3x3</Text>
                    <Text style={styles.settingDesc}>
                      Membantu komposisi lurus dan presisi
                    </Text>
                  </View>
                  <Switch
                    value={showGrid}
                    onValueChange={setShowGrid}
                    trackColor={{ false: '#3f3f46', true: '#ca8a04' }}
                    thumbColor={showGrid ? '#facc15' : '#a1a1aa'}
                  />
                </View>
              </View>

              {/* Kategori 3: Watermark Pojok Kiri Bawah */}
              <Text style={styles.sectionLabel}>WATERMARK POJOK KIRI BAWAH</Text>
              <View style={styles.cardGroup}>
                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Watermark Nama Custom</Text>
                    <Text style={styles.settingDesc}>
                      Tampilkan nama atau teks pilihan Anda
                    </Text>
                  </View>
                  <Switch
                    value={enableNameWatermark}
                    onValueChange={setEnableNameWatermark}
                    trackColor={{ false: '#3f3f46', true: '#ca8a04' }}
                    thumbColor={enableNameWatermark ? '#facc15' : '#a1a1aa'}
                  />
                </View>

                {enableNameWatermark && (
                  <View style={styles.inputWrapper}>
                    <TextInput
                      style={styles.textInput}
                      placeholder="Ketik nama watermark (misal: Shot by Budi)"
                      placeholderTextColor="#71717a"
                      value={customName}
                      onChangeText={setCustomName}
                      maxLength={40}
                    />
                  </View>
                )}

                <View style={styles.divider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Watermark Lokasi Minimalis</Text>
                    <Text style={styles.settingDesc}>
                      Hanya menampilkan Gang / Desa-Kelurahan, Kecamatan
                    </Text>
                  </View>
                  <Switch
                    value={enableLocationWatermark}
                    onValueChange={handleToggleLocationWatermark}
                    trackColor={{ false: '#3f3f46', true: '#ca8a04' }}
                    thumbColor={enableLocationWatermark ? '#facc15' : '#a1a1aa'}
                  />
                </View>

                {enableLocationWatermark && (
                  <View style={styles.locationBox}>
                    <Text style={styles.locationPreviewText}>
                      {loadingLocation
                        ? 'Mendeteksi lokasi...'
                        : locationText || 'Lokasi belum terdeteksi'}
                    </Text>
                    <TouchableOpacity
                      style={styles.refreshLocBtn}
                      onPress={fetchMinimalLocation}
                      disabled={loadingLocation}
                    >
                      <Text style={styles.refreshLocText}>Perbarui GPS</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#09090b',
  },
  offscreenCompositor: {
    position: 'absolute',
    top: 0,
    left: 0,
    opacity: 0.01,
    zIndex: -1,
  },
  permissionContainer: {
    flex: 1,
    backgroundColor: '#09090b',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
  },
  permissionTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
  },
  permissionText: {
    color: '#a1a1aa',
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 24,
  },
  viewfinderWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cameraFrame: {
    overflow: 'hidden',
    backgroundColor: '#000',
  },
  camera: {
    flex: 1,
  },
  gridOverlay: {
    ...StyleSheet.absoluteFillObject,
  },
  gridLineH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  gridLineV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  focusBox: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#facc15',
    backgroundColor: 'rgba(250, 204, 21, 0.06)',
  },
  countdownOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },
  countdownText: {
    color: '#fff',
    fontSize: 68,
    fontWeight: '700',
  },
  watermarkContainer: {
    position: 'absolute',
    left: 16,
    bottom: 16,
    right: 16,
  },
  watermarkNameText: {
    color: 'rgba(255, 255, 255, 0.95)',
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.3,
    textShadowColor: 'rgba(0, 0, 0, 0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    marginBottom: 2,
  },
  watermarkLocationText: {
    color: 'rgba(255, 255, 255, 0.88)',
    fontSize: 11.5,
    fontWeight: '400',
    letterSpacing: 0.2,
    textShadowColor: 'rgba(0, 0, 0, 0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  topBar: {
    position: 'absolute',
    top: Platform.OS === 'android' ? (RNStatusBar.currentHeight || 24) + 8 : 50,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(18, 18, 22, 0.68)',
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  topPill: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 14,
  },
  topPillActive: {
    backgroundColor: 'rgba(250, 204, 21, 0.16)',
  },
  topPillText: {
    color: '#e4e4e7',
    fontSize: 11.5,
    fontWeight: '600',
  },
  topPillTextActive: {
    color: '#facc15',
  },
  recordBadge: {
    position: 'absolute',
    top: Platform.OS === 'android' ? (RNStatusBar.currentHeight || 24) + 52 : 94,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(127, 29, 29, 0.85)',
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 14,
    gap: 6,
  },
  recordDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#ef4444',
  },
  recordTimerText: {
    color: '#fff',
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  toastBadge: {
    position: 'absolute',
    top: Platform.OS === 'android' ? (RNStatusBar.currentHeight || 24) + 52 : 94,
    alignSelf: 'center',
    backgroundColor: 'rgba(24, 24, 27, 0.82)',
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  toastText: {
    color: '#facc15',
    fontSize: 11,
    fontWeight: '600',
  },
  // Panel Bawah Ultra-Minimalis & Ringkas
  bottomDock: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingBottom: 18,
    paddingTop: 8,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(9, 9, 11, 0.78)',
  },
  modeSelectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
    gap: 8,
  },
  modeLabel: {
    color: '#71717a',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  modeLabelActive: {
    color: '#facc15',
  },
  modeLabelVideoActive: {
    color: '#ef4444',
  },
  modeDotDivider: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#3f3f46',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  galleryThumb: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  galleryThumbImage: {
    width: '100%',
    height: '100%',
  },
  galleryEmptyDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
  },
  verticalSliderCol: {
    width: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sliderTopValue: {
    color: '#a1a1aa',
    fontSize: 9.5,
    fontWeight: '700',
    marginBottom: 2,
  },
  sliderTopValueActive: {
    color: '#facc15',
  },
  sliderTouchArea: {
    width: 32,
    height: SLIDER_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sliderTrack: {
    width: 2.5,
    height: SLIDER_HEIGHT,
    borderRadius: 1.25,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sliderFill: {
    width: 2.5,
    borderRadius: 1.25,
    backgroundColor: '#facc15',
  },
  sliderThumb: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: '#facc15',
  },
  miniIconBox: {
    width: 14,
    height: 14,
    marginTop: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  focusCornerTL: {
    position: 'absolute',
    top: 1,
    left: 1,
    width: 4,
    height: 4,
    borderTopWidth: 1.3,
    borderLeftWidth: 1.3,
  },
  focusCornerTR: {
    position: 'absolute',
    top: 1,
    right: 1,
    width: 4,
    height: 4,
    borderTopWidth: 1.3,
    borderRightWidth: 1.3,
  },
  focusCornerBL: {
    position: 'absolute',
    bottom: 1,
    left: 1,
    width: 4,
    height: 4,
    borderBottomWidth: 1.3,
    borderLeftWidth: 1.3,
  },
  focusCornerBR: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 4,
    height: 4,
    borderBottomWidth: 1.3,
    borderRightWidth: 1.3,
  },
  focusCenterDot: {
    width: 2.5,
    height: 2.5,
    borderRadius: 1.25,
  },
  zoomLensCircle: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    borderWidth: 1.3,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 2,
    marginBottom: 2,
  },
  zoomPlusH: {
    width: 4,
    height: 1,
  },
  zoomPlusV: {
    position: 'absolute',
    width: 1,
    height: 4,
  },
  zoomHandle: {
    position: 'absolute',
    bottom: 1.5,
    right: 1.5,
    width: 4,
    height: 1.3,
    transform: [{ rotate: '45deg' }],
  },
  shutterSlot: {
    width: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterOuter: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 3,
    borderColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  shutterInner: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#fff',
  },
  shutterInnerVideo: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#ef4444',
  },
  shutterInnerRecording: {
    width: 22,
    height: 22,
    borderRadius: 5,
    backgroundColor: '#ef4444',
  },
  shutterInnerCancel: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: '#ef4444',
  },
  flipCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  flipIconBox: {
    width: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  flipArc: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: '#e4e4e7',
    borderRightColor: 'transparent',
  },
  flipDot: {
    position: 'absolute',
    right: 2,
    top: 3,
    width: 3.5,
    height: 3.5,
    borderRadius: 1.75,
    backgroundColor: '#facc15',
  },
  previewStage: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000',
  },
  shotWrapper: {
    width: '100%',
    maxHeight: '100%',
    position: 'relative',
  },
  shotImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  fullPreviewImage: {
    flex: 1,
    resizeMode: 'contain',
  },
  previewControls: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    paddingVertical: 18,
    backgroundColor: '#09090b',
  },
  primaryButton: {
    backgroundColor: '#facc15',
    paddingVertical: 11,
    paddingHorizontal: 22,
    borderRadius: 12,
  },
  secondaryButton: {
    backgroundColor: '#27272a',
    paddingVertical: 11,
    paddingHorizontal: 22,
    borderRadius: 12,
  },
  buttonTextDark: {
    color: '#09090b',
    fontSize: 13.5,
    fontWeight: '700',
  },
  buttonTextLight: {
    color: '#fff',
    fontSize: 13.5,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#141417',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 32,
    maxHeight: '84%',
    borderTopWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    color: '#fff',
    fontSize: 16.5,
    fontWeight: '700',
  },
  closeBtn: {
    backgroundColor: '#facc15',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 14,
  },
  closeBtnText: {
    color: '#09090b',
    fontSize: 12.5,
    fontWeight: '700',
  },
  sectionLabel: {
    color: '#71717a',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 8,
    marginBottom: 6,
    marginLeft: 4,
  },
  cardGroup: {
    backgroundColor: '#1c1c21',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 4,
    marginBottom: 12,
  },
  blockRow: {
    paddingVertical: 11,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#27272a',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  segmentBtnActive: {
    backgroundColor: 'rgba(250, 204, 21, 0.18)',
    borderColor: '#facc15',
  },
  segmentText: {
    color: '#a1a1aa',
    fontSize: 12,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: '#facc15',
    fontWeight: '700',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
  },
  settingInfo: {
    flex: 1,
    paddingRight: 12,
  },
  settingTitle: {
    color: '#f4f4f5',
    fontSize: 13.5,
    fontWeight: '600',
    marginBottom: 2,
  },
  settingDesc: {
    color: '#a1a1aa',
    fontSize: 11.5,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  inputWrapper: {
    paddingBottom: 11,
  },
  textInput: {
    backgroundColor: '#27272a',
    color: '#fff',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  locationBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#27272a',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 11,
  },
  locationPreviewText: {
    color: '#e4e4e7',
    fontSize: 12,
    fontWeight: '400',
    flex: 1,
    paddingRight: 8,
  },
  refreshLocBtn: {
    backgroundColor: 'rgba(250, 204, 21, 0.16)',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  refreshLocText: {
    color: '#facc15',
    fontSize: 11,
    fontWeight: '600',
  },
});
