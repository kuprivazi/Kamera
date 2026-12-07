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
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as MediaLibrary from 'expo-media-library';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { captureRef } from 'react-native-view-shot';
import { StatusBar } from 'expo-status-bar';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SLIDER_HEIGHT = 128;
const SETTINGS_KEY = '@kamera_settings_v1';

const toTitleCase = (str) => {
  if (!str) return '';
  return str
    .toLowerCase()
    .split(' ')
    .map((word) => {
      if (word === 'gg.' || word === 'gg') return 'Gg.';
      if (word === 'kec.' || word === 'kec') return 'Kec.';
      if (word === 'kel.' || word === 'kel') return 'Kel.';
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
};

const formatMinimalLocation = (geo) => {
  if (!geo) return '';

  let gang = '';
  let desaKelurahan = '';
  let kecamatan = '';

  const streetRaw = geo.street || geo.name || '';
  if (/\b(gg\.?|gang)\b/i.test(streetRaw)) {
    gang = streetRaw.replace(/\bno\.?\s*\d+[a-z0-9-]*/gi, '').trim();
  }

  if (geo.formattedAddress) {
    const parts = geo.formattedAddress
      .split(',')
      .map((p) => p.trim())
      .filter(
        (p) =>
          p &&
          !/^indonesia$/i.test(p) &&
          !/^\d{5}$/.test(p) &&
          !/\b(kabupaten|kab\.?|kota|provinsi|jawa|sumatera|kalimantan|sulawesi|bali|papua)\b/i.test(p)
      );

    const gangIdx = parts.findIndex((p) => /\b(gg\.?|gang)\b/i.test(p));
    if (gangIdx !== -1 && !gang) {
      gang = parts[gangIdx].replace(/\bno\.?\s*\d+[a-z0-9-]*/gi, '').trim();
    }

    const kecIdx = parts.findIndex((p) => /\b(kec\.?|kecamatan)\b/i.test(p));
    if (kecIdx !== -1) {
      kecamatan = parts[kecIdx].replace(/\b(kec\.?|kecamatan)\b/gi, '').trim();
      if (kecIdx > 0) {
        const candidate = parts[kecIdx - 1];
        if (!/\b(gg\.?|gang|jl\.?|jalan)\b/i.test(candidate) && !/^\d+$/.test(candidate)) {
          desaKelurahan = candidate.replace(/\b(desa|kel\.?|kelurahan)\b/gi, '').trim();
        }
      }
    }
  }

  if (!kecamatan) {
    kecamatan = (geo.district || geo.city || '')
      .replace(/\b(kec\.?|kecamatan)\b/gi, '')
      .trim();
  }

  if (!desaKelurahan && geo.district && geo.district !== kecamatan) {
    desaKelurahan = geo.district.replace(/\b(desa|kel\.?|kelurahan)\b/gi, '').trim();
  }

  const primaryArea = gang || desaKelurahan;
  const result = [toTitleCase(primaryArea), toTitleCase(kecamatan)]
    .filter((item, idx, arr) => item && arr.indexOf(item) === idx)
    .join(', ');

  return result || toTitleCase(geo.city || geo.subregion || '');
};

export default function App() {
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [mediaPermission, requestMediaPermission] = MediaLibrary.usePermissions();

  // Kontrol kamera utama
  const [facing, setFacing] = useState('back');
  const [flash, setFlash] = useState('off');
  const [aspectRatio, setAspectRatio] = useState('4:3');
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [countdown, setCountdown] = useState(null);
  const [zoom, setZoom] = useState(0);
  const [autofocus, setAutofocus] = useState('on');
  const [focusPoint, setFocusPoint] = useState(null);

  // Pengaturan kamera & watermark
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [mirrorFront, setMirrorFront] = useState(true);
  const [highQuality, setHighQuality] = useState(true);
  const [enableNameWatermark, setEnableNameWatermark] = useState(false);
  const [customName, setCustomName] = useState('');
  const [enableLocationWatermark, setEnableLocationWatermark] = useState(false);
  const [locationText, setLocationText] = useState('');
  const [loadingLocation, setLoadingLocation] = useState(false);

  // Hasil foto & pratinjau
  const [photoData, setPhotoData] = useState(null);
  const [lastSavedUri, setLastSavedUri] = useState(null);
  const [galleryPreviewUri, setGalleryPreviewUri] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const cameraRef = useRef(null);
  const watermarkShotRef = useRef(null);
  const startZoomRef = useRef(0);
  const focusTimeoutRef = useRef(null);
  const countdownIntervalRef = useRef(null);

  // Muat pengaturan tersimpan
  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(SETTINGS_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (typeof parsed.showGrid === 'boolean') setShowGrid(parsed.showGrid);
          if (typeof parsed.mirrorFront === 'boolean') setMirrorFront(parsed.mirrorFront);
          if (typeof parsed.highQuality === 'boolean') setHighQuality(parsed.highQuality);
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
        // Abaikan jika belum ada pengaturan
      }
    })();

    return () => {
      if (focusTimeoutRef.current) clearTimeout(focusTimeoutRef.current);
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    };
  }, []);

  // Simpan perubahan pengaturan otomatis
  useEffect(() => {
    const data = {
      showGrid,
      mirrorFront,
      highQuality,
      enableNameWatermark,
      customName,
      enableLocationWatermark,
    };
    AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(data)).catch(() => {});
  }, [showGrid, mirrorFront, highQuality, enableNameWatermark, customName, enableLocationWatermark]);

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
        const formatted = formatMinimalLocation(geos[0]);
        setLocationText(formatted);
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
          <Text style={styles.buttonTextDark}>Aktifkan Kamera</Text>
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
      const photo = await cameraRef.current.takePictureAsync({
        quality: highQuality ? 0.94 : 0.82,
      });
      setPhotoData({
        uri: photo.uri,
        width: photo.width || 3000,
        height: photo.height || 4000,
      });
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

  const hasActiveWatermark =
    (enableNameWatermark && customName.trim().length > 0) ||
    (enableLocationWatermark && locationText.trim().length > 0);

  const savePhoto = async () => {
    if (!photoData || isSaving) return;
    setIsSaving(true);
    try {
      if (!mediaPermission?.granted) {
        const res = await requestMediaPermission();
        if (!res.granted) {
          Alert.alert('Izin Ditolak', 'Izin galeri dibutuhkan untuk menyimpan foto.');
          setIsSaving(false);
          return;
        }
      }

      let finalUri = photoData.uri;

      // Cetak watermark ke dalam file gambar jika salah satu watermark aktif
      if (hasActiveWatermark && watermarkShotRef.current) {
        finalUri = await captureRef(watermarkShotRef, {
          format: 'jpg',
          quality: highQuality ? 0.94 : 0.85,
          result: 'tmpfile',
        });
      }

      await MediaLibrary.createAssetAsync(finalUri);
      setLastSavedUri(finalUri);
      setPhotoData(null);
    } catch (error) {
      Alert.alert('Gagal', 'Terjadi kesalahan saat menyimpan foto.');
    } finally {
      setIsSaving(false);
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

  // Layar pratinjau foto sebelum disimpan
  if (photoData) {
    const imgRatio = photoData.width / photoData.height;
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <View style={styles.previewStage}>
          <View
            ref={watermarkShotRef}
            collapsable={false}
            style={[styles.shotWrapper, { aspectRatio: imgRatio }]}
          >
            <Image source={{ uri: photoData.uri }} style={styles.shotImage} />
            {renderWatermarkOverlay()}
          </View>
        </View>

        <View style={styles.previewControls}>
          <TouchableOpacity
            style={styles.secondaryButton}
            disabled={isSaving}
            onPress={() => setPhotoData(null)}
          >
            <Text style={styles.buttonTextLight}>Ulangi</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.primaryButton}
            disabled={isSaving}
            onPress={savePhoto}
          >
            <Text style={styles.buttonTextDark}>
              {isSaving ? 'Menyimpan...' : 'Simpan ke Galeri'}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // Layar lihat foto terakhir dari galeri mini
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
            <Text style={styles.buttonTextLight}>Kembali ke Kamera</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {/* Viewfinder */}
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
            mirror={facing === 'front' ? mirrorFront : false}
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
                { left: focusPoint.x - 32, top: focusPoint.y - 32 },
              ]}
            />
          )}

          {countdown !== null && (
            <View style={styles.countdownOverlay} pointerEvents="none">
              <Text style={styles.countdownText}>{countdown}</Text>
            </View>
          )}

          {/* Pratinjau langsung watermark di pojok kiri bawah viewfinder */}
          {renderWatermarkOverlay()}
        </View>
      </View>

      {/* Bar Kontrol Atas */}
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

      {/* Dock Bawah + Slider Zoom Vertikal */}
      <View style={styles.bottomDock}>
        <View style={styles.shutterRow}>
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

      {/* Modal Pengaturan Kamera & Watermark */}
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
              {/* Kategori 1: Pengaturan Umum */}
              <Text style={styles.sectionLabel}>KAMERA UMUM</Text>
              <View style={styles.cardGroup}>
                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Garis Bantu Grid 3x3</Text>
                    <Text style={styles.settingDesc}>Membantu komposisi lurus dan presisi</Text>
                  </View>
                  <Switch
                    value={showGrid}
                    onValueChange={setShowGrid}
                    trackColor={{ false: '#3f3f46', true: '#ca8a04' }}
                    thumbColor={showGrid ? '#facc15' : '#a1a1aa'}
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Mirror Kamera Depan</Text>
                    <Text style={styles.settingDesc}>Balik hasil foto selfie secara horizontal</Text>
                  </View>
                  <Switch
                    value={mirrorFront}
                    onValueChange={setMirrorFront}
                    trackColor={{ false: '#3f3f46', true: '#ca8a04' }}
                    thumbColor={mirrorFront ? '#facc15' : '#a1a1aa'}
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Kualitas Foto Tinggi</Text>
                    <Text style={styles.settingDesc}>Detail maksimal dengan kompresi minimal</Text>
                  </View>
                  <Switch
                    value={highQuality}
                    onValueChange={setHighQuality}
                    trackColor={{ false: '#3f3f46', true: '#ca8a04' }}
                    thumbColor={highQuality ? '#facc15' : '#a1a1aa'}
                  />
                </View>
              </View>

              {/* Kategori 2: Watermark Custom & Lokasi */}
              <Text style={styles.sectionLabel}>WATERMARK POJOK KIRI BAWAH</Text>
              <View style={styles.cardGroup}>
                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>Watermark Nama Custom</Text>
                    <Text style={styles.settingDesc}>Tampilkan nama atau teks pilihan Anda</Text>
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
  // Watermark pojok kiri bawah (font ringan, tidak kaku, tidak terlalu tebal)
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
    paddingHorizontal: 11,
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
  buttonTextDark: {
    color: '#09090b',
    fontSize: 14,
    fontWeight: '700',
  },
  buttonTextLight: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  // Styling Modal Pengaturan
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
    paddingBottom: 34,
    maxHeight: '82%',
    borderTopWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    color: '#fff',
    fontSize: 17,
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
    fontSize: 13,
    fontWeight: '700',
  },
  sectionLabel: {
    color: '#71717a',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 10,
    marginBottom: 8,
    marginLeft: 4,
  },
  cardGroup: {
    backgroundColor: '#1c1c21',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 4,
    marginBottom: 14,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  settingInfo: {
    flex: 1,
    paddingRight: 12,
  },
  settingTitle: {
    color: '#f4f4f5',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 2,
  },
  settingDesc: {
    color: '#a1a1aa',
    fontSize: 12,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  inputWrapper: {
    paddingBottom: 12,
  },
  textInput: {
    backgroundColor: '#27272a',
    color: '#fff',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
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
    paddingVertical: 10,
    marginBottom: 12,
  },
  locationPreviewText: {
    color: '#e4e4e7',
    fontSize: 12.5,
    fontWeight: '400',
    flex: 1,
    paddingRight: 8,
  },
  refreshLocBtn: {
    backgroundColor: 'rgba(250, 204, 21, 0.16)',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  refreshLocText: {
    color: '#facc15',
    fontSize: 11.5,
    fontWeight: '600',
  },
});
