import React, { useState } from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';

import { C } from '@/lib/theme';
export interface Point {
  label: string; // short label for the axis, e.g. "3 Dec"
  value: number;
  detail?: string; // shown when the point is tapped
}

// A line with dots and a soft fill. Tap a dot to see its value.
export function LineChart({
  data,
  height = 160,
  color = C.accent,
  format = (value) => String(value),
  emptyText = 'Nothing yet',
}: {
  data: Point[];
  height?: number;
  color?: string;
  format?: (value: number) => string;
  emptyText?: string;
}) {
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [fillId] = useState(() => `fill${Math.random().toString(36).slice(2, 8)}`); // unique per chart
  const selected = picked !== null && picked < data.length ? picked : data.length - 1;

  const pad = 10;
  const values = data.map((point) => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  // Some room above and below so a flat line sits in the middle
  const spread = high - low || Math.max(1, high * 0.1);
  const min = low - spread * 0.15;
  const max = high + spread * 0.15;

  const x = (index: number) => (data.length === 1 ? width / 2 : pad + (index / (data.length - 1)) * (width - pad * 2));
  const y = (value: number) => pad + (1 - (value - min) / (max - min)) * (height - pad * 2);

  const line = data.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index)},${y(point.value)}`).join(' ');
  const area = data.length > 1 ? `${line} L${x(data.length - 1)},${height} L${x(0)},${height} Z` : '';

  return (
    <View>
      <View className="flex-row items-baseline justify-between mb-2">
        <Text className="text-th-text text-xl font-bold">{data[selected] ? format(data[selected].value) : '-'}</Text>
        <Text className="text-th-muted text-xs">{data[selected]?.detail ?? data[selected]?.label ?? ''}</Text>
      </View>

      <View style={{ height }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {width > 0 && data.length > 0 ? (
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={color} stopOpacity={0.35} />
                <Stop offset="1" stopColor={color} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Line x1={0} y1={height - 0.5} x2={width} y2={height - 0.5} stroke={C.line} strokeWidth={1} />
            {area ? <Path d={area} fill={`url(#${fillId})`} /> : null}
            {data.length > 1 ? <Path d={line} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null}
            {data[selected] ? <Line x1={x(selected)} y1={0} x2={x(selected)} y2={height} stroke={C.line2} strokeWidth={1} strokeDasharray="3 4" /> : null}
            {data.map((point, index) => (
              <Circle
                key={index}
                cx={x(index)}
                cy={y(point.value)}
                r={index === selected ? 5.5 : 3.5}
                fill={index === selected ? color : C.ink}
                stroke={color}
                strokeWidth={2}
              />
            ))}
          </Svg>
        ) : null}

        {/* Tap areas over the dots */}
        <View className="absolute inset-0 flex-row">
          {data.map((_, index) => (
            <TouchableOpacity key={index} style={{ flex: 1 }} activeOpacity={1} onPress={() => setPicked(index)} />
          ))}
        </View>

        {data.length === 0 ? (
          <View className="absolute inset-0 items-center justify-center" pointerEvents="none">
            <Text className="text-th-dim text-sm">{emptyText}</Text>
          </View>
        ) : null}
      </View>

      {data.length > 1 ? (
        <View className="flex-row justify-between mt-2">
          <Text className="text-th-dim text-[10px]">{data[0].label}</Text>
          <Text className="text-th-dim text-[10px]">{data[data.length - 1].label}</Text>
        </View>
      ) : null}
    </View>
  );
}
