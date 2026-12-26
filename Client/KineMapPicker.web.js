import React from 'react';
import { View, Text, TextInput } from 'react-native';

export default function KineMapPicker({ coordinate, onChange }) {
  return (
    <View style={{ backgroundColor: '#e5f2eb', borderRadius: 16, padding: 16, marginTop: 12 }}>
      <Text style={{ color: '#16332d', fontWeight: '700' }}>Position du cabinet</Text>
      <Text style={{ color: '#78877f', fontSize: 12, marginTop: 5 }}>Saisissez les coordonnées du repère Google Maps.</Text>
      <TextInput keyboardType="decimal-pad" value={coordinate ? String(coordinate.latitude) : ''} onChangeText={v => onChange({ latitude: Number(v), longitude: coordinate?.longitude || 0 })} placeholder="Latitude" style={{ backgroundColor: 'white', borderRadius: 10, padding: 12, marginTop: 10 }} />
      <TextInput keyboardType="decimal-pad" value={coordinate ? String(coordinate.longitude) : ''} onChangeText={v => onChange({ latitude: coordinate?.latitude || 0, longitude: Number(v) })} placeholder="Longitude" style={{ backgroundColor: 'white', borderRadius: 10, padding: 12, marginTop: 8 }} />
    </View>
  );
}
