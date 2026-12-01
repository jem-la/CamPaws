import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { RED } from '@/components/form-field';
import { api } from '@/lib/api';
import { type Dog } from '@/lib/dogs-store';
import { distanceMeters, formatDistance } from '@/lib/geo';

// Search distances in meters that the user can pick from.
const RADII = [250, 500, 1000, 2000];

type Coords = { latitude: number; longitude: number };
type Found = { dog: Dog; meters: number };

// "Dogs near me": asks for the phone's location, then lists dogs last seen within the chosen radius.
export function NearbyPanel({
  dogs,
  onLocated,
}: {
  dogs: Dog[];
  onLocated?: (coords: Coords, radiusMeters: number) => void;
}) {
  const [radius, setRadius] = useState(500);
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Found[] | null>(null);
  const [error, setError] = useState<string | undefined>();

  const search = async (r = radius) => {
    setBusy(true);
    setError(undefined);

    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setError('Allow location access to find dogs near you.');
        return;
      }

      const { coords } = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const here = {
        latitude: coords.latitude,
        longitude: coords.longitude,
      };

      // The server finds the dogs; we match them back to the dogs already loaded in the app.
      const list = await api.nearbyDogs(here.latitude, here.longitude, r);
      const byId = new Map(dogs.map((dog) => [dog.id, dog]));

      setFound(
        list
          .map((dto) => ({ dog: byId.get(String(dto.dogId)), dto }))
          .filter((entry): entry is { dog: Dog; dto: (typeof list)[number] } => !!entry.dog)
          .map(({ dog, dto }) => ({
            dog,
            meters: distanceMeters(here, {
              latitude: dto.latitude ?? here.latitude,
              longitude: dto.longitude ?? here.longitude,
            }),
          })),
      );

      // Tell the map to zoom to the user's spot.
      onLocated?.(here, r);
    } catch (e) {
      setError((e as Error).message || 'Couldn’t find your location.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>Dogs near me</Text>

      <View style={styles.chips}>
        {RADII.map((r) => (
          <Pressable
            key={r}
            accessibilityRole="button"
            accessibilityState={{ selected: r === radius }}
            onPress={() => {
              setRadius(r);
              // If results are already showing, re-run the search with the new radius.
              if (found) void search(r);
            }}
            style={[styles.chip, r === radius && styles.chipOn]}>
            <Text style={[styles.chipText, r === radius && styles.chipTextOn]}>
              {formatDistance(r)}
            </Text>
          </Pressable>
        ))}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Find nearby dogs"
          accessibilityState={{ disabled: busy, busy }}
          onPress={() => search()}
          disabled={busy}
          style={styles.go}>
          {busy ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.goText}>Find nearby dogs</Text>
          )}
        </Pressable>
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      {found && found.length === 0 && (
        <Text style={styles.muted}>
          No dogs have been seen within {formatDistance(radius)} of you.
        </Text>
      )}

      {found?.map(({ dog, meters }) => (
        <Pressable
          key={dog.id}
          accessibilityRole="button"
          style={styles.item}
          onPress={() =>
            router.push(
              { pathname: '/explore/[id]', params: { id: dog.id } },
              { withAnchor: true },
            )
          }>
          <Text style={styles.itemName}>{dog.name}</Text>
          <Text style={styles.itemMeta}>
            {formatDistance(meters)} away{dog.location ? ` · ${dog.location}` : ''}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingVertical: 16, gap: 10 },
  title: { fontSize: 18, fontWeight: '800', color: '#28242b' },
  chips: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  chip: {
    borderWidth: 1,
    borderColor: '#e7dfe1',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipOn: { borderColor: RED, backgroundColor: '#fff0f1' },
  chipText: { fontSize: 12, color: '#5d565c' },
  chipTextOn: { color: RED, fontWeight: '700' },
  go: {
    backgroundColor: RED,
    borderRadius: 10,
    paddingHorizontal: 18,
    height: 36,
    minWidth: 136,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  error: { color: '#b3182d', fontSize: 13 },
  muted: { color: '#8b858b', fontSize: 13 },
  item: {
    borderWidth: 1,
    borderColor: '#eee7e8',
    borderRadius: 12,
    padding: 12,
    gap: 2,
  },
  itemName: { fontSize: 15, fontWeight: '800', color: '#2d272d' },
  itemMeta: { fontSize: 12, color: '#8f858b' },
});