import React from 'react';
import MapView, { Marker } from 'react-native-maps';

const TUNIS = { latitude: 36.8065, longitude: 10.1815 };

export default function KineMapPicker({ coordinate, onChange }) {
  const center = coordinate || TUNIS;
  const region = { ...center, latitudeDelta: 0.018, longitudeDelta: 0.018 };
  const update = event => onChange(event.nativeEvent.coordinate);
  return (
    <MapView style={{ height: 330, borderRadius: 16, marginTop: 12 }} initialRegion={region} onPress={update}>
      {coordinate && <Marker coordinate={coordinate} draggable onDragEnd={update} title="Mon cabinet" />}
    </MapView>
  );
}
