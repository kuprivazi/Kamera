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
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as MediaLibrary from 'expo-media-library';
import { StatusBar } from 'expo-status-bar';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SLIDER_HEIGHT = 128;

export default function App() {
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [mediaPermission, requestMediaPermission] = MediaLibrary.usePermissions();

  const [facing, setFacing] = useState('back');
  const [flash, setFlash] = useState('off');
  const [aspectRatio, setAspectRatio] = useState('4:3'); // '4:3' | '16:9' | 'FULL'
  const [showGrid, setShowGrid] = useState(true);
  const [timerSeconds, setTimerSeconds] = useState(0); // 0 | 3 | 10
  const [countdown, setCountdown] = useState(null);

  const [zoom, setZoom] = useState(0); // 0.0 - 1.0 (tampil sebagai 1.0x - 8.0x)
  const [autofocus, setAutofocus] = useState('on');
  const [focusPoint, setFocusPoint] = useState(null);

  const [photoUri, setPhotoUri] = useState(null);
  const [lastSavedUri, setLastSavedUri] = useState(null);
  const [galleryPreviewUri, setGalleryPreviewUri] = useState(null);

  const cameraRef = useRef(null);
  const startZoomRef = useRef(0);
  const focusTimeoutRef = useRef(null);
  const countdownIntervalRef = useRef(null);

  useEffect(() => {
    return () => {
      if (focusTimeoutRef.current) clearTimeout(focusTimeoutRef.current);
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    };
  }, []);

  const zoomPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        startZoomRef.current = zoom;
      },
      onPanResponderMove: (_, gestureState) => {
        const delta = -gestureState.dy / SLIDER_HEIGHT;
        const nextZoom = Math.min(1, Math.max(0, startZoomRef.current + delta));
        setZoom(nextZoom);
      },
    })
  ).current;

  // Sinkronkan startZoomRef saat state zoom berubah
  startZoomRef.current = zoom;

  if (!cameraPermission) {
    return <View style={styles.container} />;
  }

  if (!cameraPermission.granted) {
    return (
      <SafeAreaView style={styles.permissionContainer}>
        <StatusBar style="light" />
        <Text style={styles.permissionTitle}>Akses Kamera Diperlukan</Text>
        <Text style={styles.permissionText}>
          Izinkan aplikasi mengakses kamera untuk mulai memotret.
        </Text>
        <TouchableOpacity style={styles.primaryButton} onPress={requestCameraPermission}>
          <Text style={styles.buttonText}>Aktifkan Kamera</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const toggleFacing = () => {
    setFacing((prev) => (prev === 'back' ? 'front' : 'back'));
    setZoom(0);
  };

  const toggleFlash = () => {
    setFlash((prev) => (prev === 'off' ? 'auto' : prev === 'auto' ? 'on' : 'off'));
  };

  const toggleAspectRatio = () => {
    setAspectRatio((prev) => (prev === '4:3' ? '16:9' : prev === '16:9' ? 'FULL' : '4:3'));
  };

  const toggleTimer = () => {
    setTimerSeconds((prev) => (prev === 0 ? 3 : prev === 3 ? 10 : 0));
  };

  const handleViewfinderTap = (event) => {
    const { locationX, locationY } = event.nativeEvent;
    setFocusPoint({ x: locationX, y: locationY });
    setAutofocus('off');

    if (focusTimeoutRef.current) clearTimeout(focusTimeoutRef.current);
    focusTimeoutRef.current = setTimeout(() => {
      setAutofocus('on');
    }, 120);

    setTimeout(() => {
      setFocusPoint(null);
    }, 1400);
  };

  const captureNow = async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.88 });
      setPhotoUri(photo.uri);
    } catch (error) {
      Alert.alert('Gagal', 'Tidak dapat mengambil foto.');
    }
  };

  const handleShutterPress = () => {
    if (countdown !== null) {
      clearInterval(countdownIntervalRef.current);
      setCountdown(null);
      return;
    }

    if (timerSeconds === 0) {
      captureNow();
      return;
    }

    let remaining = timerSeconds;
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

  const savePhoto = async () => {
    try {
      if (!mediaPermission?.granted) {
        const res = await requestMediaPermission();
        if (!res.granted) {
          Alert.alert('Izin Ditolak', 'Izin galeri dibutuhkan untuk menyimpan foto.');
          return;
        }
      }
      await MediaLibrary.createAssetAsync(photoUri);
      setLastSavedUri(photoUri);
      setPhotoUri(null);
    } catch (error) {
      Alert.alert('Gagal', 'Terjadi kesalahan saat menyimpan foto.');
    }
  };

  const getCameraFrameStyle = () => {
    if (aspectRatio === '4:3') {
      return { width: SCREEN_WIDTH, height: (SCREEN_WIDTH * 4) / 3 };
    }
    if (aspectRatio === '16:9') {
      return { width: SCREEN_WIDTH, height: (SCREEN_WIDTH * 16) / 9 };
    }
    return { flex: 1, width: SCREEN_WIDTH };
  };

  const displayZoom = (1 + zoom * 7).toFixed(1);

  // Layar pratinjau hasil jepretan sebelum disimpan
  if (photoUri) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <Image source={{ uri: photoUri }} style={styles.previewImage} />
        <View style={styles.previewControls}>
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => setPhotoUri(null)}
          >
            <Text style={styles.buttonText}>Ulangi</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.primaryButton} onPress={savePhoto}>
            <Text style={styles.buttonText}>Simpan ke Galeri</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // Layar lihat foto terakhir yang baru disimpan
  if (galleryPreviewUri) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <Image source={{ uri: galleryPreviewUri }} style={styles.previewImage} />
        <View style={styles.previewControls}>
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => setGalleryPreviewUri(null)}
          >
            <Text style={styles.buttonText}>Kembali ke Kamera</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {/* Area Viewfinder */}
      <View style={styles.viewfinderWrapper}>
        <View
          style={[styles.cameraFrame, getCameraFrameStyle()]}
          onTouchEnd={handleViewfinderTap}
        >
          <CameraView
            ref={cameraRef}
            style={styles.camera}
            facing={facing}
            flash={flash}
            zoom={zoom}
            autofocus={autofocus}
          />

          {/* Garis Bantu Grid 3x3 */}
          {showGrid && (
            <View style={styles.gridOverlay} pointerEvents="none">
              <View style={[styles.gridLineH, { top: '33.33%' }]} />
              <View style={[styles.gridLineH, { top: '66.66%' }]} />
              <View style={[styles.gridLineV, { left: '33.33%' }]} />
              <View style={[styles.gridLineV, { left: '66.66%' }]} />
            </View>
          )}

          {/* Indikator Fokus Sentuh */}
          {focusPoint && (
            <View
              pointerEvents="none"
              style={[
                styles.focusBox,
                { left: focusPoint.x - 32, top: focusPoint.y - 32 },
              ]}
            />
          )}

          {/* Angka Hitung Mundur Timer */}
          {countdown !== null && (
            <View style={styles.countdownOverlay} pointerEvents="none">
              <Text style={styles.countdownText}>{countdown}</Text>
            </View>
          )}
        </View>
      </View>

      {/* Bar Kontrol Atas Melayang */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={[styles.topPill, flash !== 'off' && styles.topPillActive]}
          onPress={toggleFlash}
        >
          <Text style={[styles.topPillText, flash !== 'off' && styles.topPillTextActive]}>
            Flash {flash.toUpperCase()}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.topPill} onPress={toggleAspectRatio}>
          <Text style={styles.topPillText}>{aspectRatio}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.topPill, showGrid && styles.topPillActive]}
          onPress={() => setShowGrid((prev) => !prev)}
        >
          <Text style={[styles.topPillText, showGrid && styles.topPillTextActive]}>
            Grid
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
      </View>

      {/* Dock Kontrol Bawah + Slider Zoom Vertikal di Samping Shutter */}
      <View style={styles.bottomDock}>
        <View style={styles.shutterRow}>
          {/* Kiri: Pratinjau Galeri Mini */}
          <View style={styles.sideSlot}>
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
          </View>

          {/* Tengah: Tombol Shutter */}
          <TouchableOpacity
            style={styles.shutterOuter}
            activeOpacity={0.8}
            onPress={handleShutterPress}
          >
            <View
              style={[
                styles.shutterInner,
                countdown !== null && styles.shutterInnerCancel,
              ]}
            />
          </TouchableOpacity>

          {/* Kanan: Slider Zoom Vertikal + Tombol Balik Kamera */}
          <View style={styles.rightCluster}>
            <View style={styles.zoomContainer}>
              <TouchableOpacity onPress={() => setZoom(0)} activeOpacity={0.7}>
                <Text style={styles.zoomLabel}>{displayZoom}x</Text>
              </TouchableOpacity>

              <View
                style={styles.zoomTrackTouchArea}
                {...zoomPanResponder.panHandlers}
              >
                <View style={styles.zoomTrack}>
                  <View
                    style={[
                      styles.zoomFill,
                      { height: `${Math.max(6, zoom * 100)}%` },
                    ]}
                  />
                  <View
                    style={[
                      styles.zoomThumb,
                      { bottom: `${zoom * 86}%` },
                    ]}
                  />
                </View>
              </View>
            </View>

            <TouchableOpacity style={styles.flipButton} onPress={toggleFacing}>
              <Text style={styles.flipText}>
                {facing === 'back' ? 'Depan' : 'Belakang'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#09090b',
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
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  gridLineV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  focusBox: {
    position: 'absolute',
    width: 64,
    height: 64,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#facc15',
    backgroundColor: 'rgba(250, 204, 21, 0.08)',
  },
  countdownOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },
  countdownText: {
    color: '#fff',
    fontSize: 72,
    fontWeight: '700',
  },
  topBar: {
    position: 'absolute',
    top: Platform.OS === 'android' ? (RNStatusBar.currentHeight || 24) + 10 : 52,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(18, 18, 22, 0.72)',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  topPill: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
  },
  topPillActive: {
    backgroundColor: 'rgba(250, 204, 21, 0.18)',
  },
  topPillText: {
    color: '#e4e4e7',
    fontSize: 12,
    fontWeight: '600',
  },
  topPillTextActive: {
    color: '#facc15',
  },
  bottomDock: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingBottom: 34,
    paddingTop: 18,
    paddingHorizontal: 20,
    backgroundColor: 'rgba(9, 9, 11, 0.78)',
  },
  shutterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sideSlot: {
    width: 96,
    alignItems: 'flex-start',
  },
  galleryThumb: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  galleryThumbImage: {
    width: '100%',
    height: '100%',
  },
  galleryEmptyDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
  },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  shutterInner: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: '#fff',
  },
  shutterInnerCancel: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#ef4444',
  },
  rightCluster: {
    width: 112,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 12,
  },
  zoomContainer: {
    alignItems: 'center',
    backgroundColor: 'rgba(24, 24, 27, 0.85)',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  zoomLabel: {
    color: '#facc15',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 6,
  },
  zoomTrackTouchArea: {
    width: 26,
    height: SLIDER_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  zoomTrack: {
    width: 4,
    height: SLIDER_HEIGHT,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  zoomFill: {
    width: 4,
    borderRadius: 2,
    backgroundColor: '#facc15',
  },
  zoomThumb: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: '#facc15',
  },
  flipButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 18,
  },
  flipText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '600',
  },
  previewImage: {
    flex: 1,
    resizeMode: 'contain',
  },
  previewControls: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    paddingVertical: 20,
    backgroundColor: '#09090b',
  },
  primaryButton: {
    backgroundColor: '#facc15',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  secondaryButton: {
    backgroundColor: '#27272a',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  buttonText: {
    color: '#09090b',
    fontSize: 14,
    fontWeight: '700',
  },
});
      
