import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Location from 'expo-location';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';

const DEFAULT_LATITUDE = -10.1666;
const DEFAULT_LONGITUDE = 123.5833;
const MAP_SOURCE = { html: `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://unpkg.com; style-src 'unsafe-inline' https://unpkg.com; img-src data: blob: https://tile.openstreetmap.org https://unpkg.com; connect-src https://tile.openstreetmap.org; font-src data: https://unpkg.com;" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html,body,#map{height:100%;width:100%;margin:0;padding:0}body{font-family:Arial,sans-serif}
    .leaflet-control-attribution{font-size:10px;background:rgba(255,255,255,.92)!important}
    .leaflet-control-zoom a{color:#202124!important;background:#fff!important;border-color:#dadce0!important}
    .cleanservice-marker{width:30px;height:40px;position:relative}
    .cleanservice-marker:before{content:'';position:absolute;left:4px;top:1px;width:22px;height:22px;border:3px solid #fff;border-radius:50%;background:#1a73e8;box-shadow:0 1px 5px #20212499}
    .cleanservice-marker:after{content:'';position:absolute;left:11px;top:20px;width:10px;height:10px;background:#1a73e8;border-right:2px solid #fff;border-bottom:2px solid #fff;transform:rotate(45deg);box-shadow:2px 2px 3px #20212455}
  </style>
</head>
<body>
  <div id="map" aria-label="Peta OpenStreetMap"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    (function () {
      var defaultPoint = [-10.1666, 123.5833];
      var map = L.map('map', { zoomControl: true, attributionControl: true }).setView(defaultPoint, 12);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }).addTo(map);
      var marker = null;
      var selectedIcon = L.divIcon({ className: '', html: '<div class="cleanservice-marker"></div>', iconSize: [30, 40], iconAnchor: [15, 38] });
      function valid(lat, lng) {
        return typeof lat === 'number' && Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
          typeof lng === 'number' && Number.isFinite(lng) && lng >= -180 && lng <= 180;
      }
      function sendPoint(point) {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'location-selected', latitude: point.lat, longitude: point.lng
          }));
        }
      }
      function placeMarker(point, centerMap) {
        if (marker) {
          marker.setLatLng(point);
        } else {
          marker = L.marker(point, { draggable: true, icon: selectedIcon }).addTo(map);
          marker.on('dragend', function (event) { sendPoint(event.target.getLatLng()); });
        }
        if (centerMap) map.setView(point, Math.max(map.getZoom(), 15));
      }
      window.cleanServiceSetLocation = function (lat, lng) {
        if (!valid(lat, lng)) return;
        placeMarker(L.latLng(lat, lng), true);
      };
      window.cleanServiceClearLocation = function () {
        if (marker) { map.removeLayer(marker); marker = null; }
        map.setView(defaultPoint, 12);
      };
      map.on('click', function (event) {
        placeMarker(event.latlng, false);
        sendPoint(event.latlng);
      });
    })();
  </script>
</body>
</html>` };

type LocationPoint = {
  latitude: number;
  longitude: number;
  source: 'saved' | 'gps' | 'manual';
  accuracy: number | null;
};

type LocationMapProps = {
  latitude: number | null;
  longitude: number | null;
  onLocationChange: (latitude: number, longitude: number) => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

function hasValidCoordinates(latitude: number | null, longitude: number | null): boolean {
  return (
    typeof latitude === 'number' && Number.isFinite(latitude) &&
    latitude >= -90 && latitude <= 90 &&
    typeof longitude === 'number' && Number.isFinite(longitude) &&
    longitude >= -180 && longitude <= 180
  );
}

export default function LocationMap({
  latitude,
  longitude,
  onLocationChange,
  disabled = false,
  style,
}: LocationMapProps) {
  const webViewRef = useRef<WebView<{}>>(null);
  const hasManualSelection = useRef(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [isGettingLocation, setIsGettingLocation] = useState(false);
  const [locationMessage, setLocationMessage] = useState('Pilih titik pada peta atau gunakan GPS.');
  const [selectedPoint, setSelectedPoint] = useState<LocationPoint | null>(() =>
    latitude !== null && longitude !== null && hasValidCoordinates(latitude, longitude)
      ? { latitude, longitude, source: 'saved', accuracy: null }
      : null,
  );

  useEffect(() => {
    if (latitude !== null && longitude !== null && hasValidCoordinates(latitude, longitude)) {
      setSelectedPoint((current) => {
        if (current?.latitude === latitude && current.longitude === longitude) return current;
        hasManualSelection.current = false;
        return { latitude, longitude, source: 'saved', accuracy: null };
      });
    } else {
      hasManualSelection.current = false;
      setSelectedPoint(null);
    }
  }, [latitude, longitude]);

  useEffect(() => {
    if (!isLoaded) return;
    const script = selectedPoint
      ? `window.cleanServiceSetLocation(${selectedPoint.latitude}, ${selectedPoint.longitude}); true;`
      : 'window.cleanServiceClearLocation(); true;';
    webViewRef.current?.injectJavaScript(script);
  }, [isLoaded, selectedPoint]);

  const handleMessage = (event: WebViewMessageEvent) => {
    const rawData = event.nativeEvent.data;
    if (rawData.length > 256) return;

    try {
      const message: unknown = JSON.parse(rawData);
      if (!message || typeof message !== 'object') return;
      const payload = message as { type?: unknown; latitude?: unknown; longitude?: unknown };
      if (
        payload.type !== 'location-selected' ||
        typeof payload.latitude !== 'number' ||
        typeof payload.longitude !== 'number' ||
        !hasValidCoordinates(payload.latitude, payload.longitude)
      ) return;

      hasManualSelection.current = true;
      setSelectedPoint({ latitude: payload.latitude, longitude: payload.longitude, source: 'manual', accuracy: null });
      setLocationMessage('Lokasi dipilih manual. Tekan “Gunakan Lokasi Ini” untuk menerapkan.');
    } catch {
      // Abaikan pesan WebView yang bukan JSON valid.
    }
  };

  const handleGetCurrentLocation = async () => {
    if (disabled || isGettingLocation) return;
    setIsGettingLocation(true);
    setLocationMessage('Mengambil posisi GPS…');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setLocationMessage('Izin GPS ditolak. Anda tetap dapat memilih titik secara manual.');
        return;
      }

      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const accuracy = position.coords.accuracy;
      if (hasManualSelection.current) {
        setLocationMessage(
          accuracy !== null && accuracy > 50
            ? `Akurasi GPS ${Math.round(accuracy)} m (>50 m). Pilihan manual Anda tetap dipertahankan.`
            : 'GPS diperbarui, tetapi pilihan manual Anda tetap dipertahankan.',
        );
        return;
      }

      setSelectedPoint({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        source: 'gps',
        accuracy,
      });
      setLocationMessage(
        accuracy !== null && accuracy > 50
          ? `Akurasi GPS sekitar ${Math.round(accuracy)} m. Hasil mungkin kurang tepat; Anda dapat memilih titik manual.`
          : 'Lokasi GPS diperoleh. Tekan “Gunakan Lokasi Ini” untuk menerapkan.',
      );
    } catch {
      setLocationMessage('GPS gagal diperoleh. Periksa GPS perangkat atau pilih titik secara manual.');
    } finally {
      setIsGettingLocation(false);
    }
  };

  const applySelectedLocation = () => {
    if (disabled || !selectedPoint || !hasValidCoordinates(selectedPoint.latitude, selectedPoint.longitude)) return;
    onLocationChange(selectedPoint.latitude, selectedPoint.longitude);
    setLocationMessage('Lokasi telah diterapkan pada pemesanan.');
  };

  const formattedCoordinates = selectedPoint
    ? `${selectedPoint.latitude.toFixed(6)}, ${selectedPoint.longitude.toFixed(6)}`
    : 'Belum dipilih';

  return (
    <View style={[styles.container, disabled && styles.disabled, style]}>
      <View style={styles.mapViewport}>
        <WebView<{}>
          ref={webViewRef}
          source={MAP_SOURCE}
          style={styles.webView}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled={false}
          javaScriptCanOpenWindowsAutomatically={false}
          setSupportMultipleWindows={false}
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          mixedContentMode="never"
          nestedScrollEnabled
          pointerEvents={disabled ? 'none' : 'auto'}
          onMessage={handleMessage}
          onLoadStart={() => setIsLoaded(false)}
          onLoadEnd={() => {
            setHasLoadError(false);
            setIsLoaded(true);
          }}
          onError={() => {
            setHasLoadError(true);
            setIsLoaded(false);
          }}
          onShouldStartLoadWithRequest={(request) => {
            if (request.url === 'about:blank') return true;
            if (request.url === 'https://www.openstreetmap.org/copyright') {
              void Linking.openURL(request.url);
            }
            return false;
          }}
          accessibilityLabel="Peta jalan OpenStreetMap. Geser atau zoom, ketuk untuk memilih lokasi, dan geser marker."
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ambil lokasi GPS terbaru"
          onPress={handleGetCurrentLocation}
          disabled={disabled || isGettingLocation}
          style={({ pressed }) => [styles.gpsButton, pressed && styles.pressedButton]}
        >
          {isGettingLocation ? <ActivityIndicator color="#202124" /> : <Text style={styles.gpsIcon}>◎</Text>}
        </Pressable>
        {hasLoadError ? (
          <View style={styles.errorOverlay} pointerEvents="none">
            <Text style={styles.errorText}>Peta gagal dimuat. Periksa koneksi internet.</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.locationPanel}>
        <Text style={styles.panelLabel}>LOKASI TERPILIH</Text>
        <Text style={styles.coordinates}>{formattedCoordinates}</Text>
        {selectedPoint?.source === 'gps' && selectedPoint.accuracy !== null ? (
          <Text style={[styles.accuracy, selectedPoint.accuracy > 50 && styles.accuracyWarning]}>
            Akurasi GPS ±{Math.round(selectedPoint.accuracy)} m
            {selectedPoint.accuracy > 50 ? ' · kurang akurat (>50 m)' : ''}
          </Text>
        ) : null}
        <Text style={styles.locationMessage}>{locationMessage}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={applySelectedLocation}
          disabled={disabled || !selectedPoint}
          style={({ pressed }) => [
            styles.useButton,
            (!selectedPoint || disabled) && styles.useButtonDisabled,
            pressed && selectedPoint && !disabled && styles.pressedButton,
          ]}
        >
          <Text style={styles.useButtonText}>Gunakan Lokasi Ini</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#000000',
    borderRadius: 5,
    marginVertical: 10,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 4,
  },
  mapViewport: {
    height: 230,
    position: 'relative',
    backgroundColor: '#E8EAED',
  },
  webView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  disabled: {
    opacity: 0.65,
  },
  gpsButton: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#000000',
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
    elevation: 4,
  },
  gpsIcon: {
    color: '#1A73E8',
    fontSize: 29,
    lineHeight: 34,
    fontWeight: '900',
  },
  locationPanel: {
    padding: 12,
    borderTopWidth: 2,
    borderTopColor: '#000000',
  },
  panelLabel: {
    color: '#5F6368',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  coordinates: {
    marginTop: 3,
    color: '#202124',
    fontSize: 14,
    fontWeight: '800',
  },
  accuracy: {
    marginTop: 4,
    color: '#137333',
    fontSize: 11,
    fontWeight: '700',
  },
  accuracyWarning: {
    color: '#B06000',
  },
  locationMessage: {
    marginTop: 5,
    marginBottom: 9,
    color: '#5F6368',
    fontSize: 11,
    lineHeight: 15,
  },
  useButton: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#000000',
    borderRadius: 4,
    backgroundColor: '#FACC15',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  useButtonDisabled: {
    backgroundColor: '#E5E7EB',
  },
  useButtonText: {
    color: '#000000',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  pressedButton: {
    opacity: 0.75,
  },
  errorOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
    backgroundColor: '#FFFFFF',
  },
  errorText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
});
