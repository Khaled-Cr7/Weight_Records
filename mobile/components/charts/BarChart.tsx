import React, { useState } from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import Svg, { Line, Rect } from 'react-native-svg';

import { C } from '@/lib/theme';
export interface Bar {
  label: string; // under the bar (can be '')
  value: number;
  detail?: string; // shown when the bar is tapped, e.g. "Week of 1 Dec"
}

// Vertical bars. Tap a bar to see its value. An optional dashed goal line.
export function BarChart({
  data,
  height = 150,
  color = C.primary,
  dim = C.line4,
  goal,
  format = (value) => String(value),
  emptyText = 'Nothing yet',
}: {
  data: Bar[];
  height?: number;
  color?: string;
  dim?: string;
  goal?: number;
  format?: (value: number) => string;
  emptyText?: string;
}) {
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);

  const max = Math.max(goal ?? 0, ...data.map((bar) => bar.value), 0);
  const selected = picked ?? data.length - 1;
  const slot = data.length > 0 ? width / data.length : 0;
  const barWidth = Math.max(4, Math.min(28, slot * 0.6));
  const y = (value: number) => (max > 0 ? height - (value / max) * (height - 6) : height);
  const empty = data.every((bar) => bar.value === 0);

  return (
    <View>
      <View className="flex-row items-baseline justify-between mb-2">
        <Text className="text-th-text text-xl font-bold">{data[selected] ? format(data[selected].value) : '-'}</Text>
        <Text className="text-th-muted text-xs">{data[selected]?.detail ?? data[selected]?.label ?? ''}</Text>
      </View>

      <View style={{ height }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            <Line x1={0} y1={height - 0.5} x2={width} y2={height - 0.5} stroke={C.line} strokeWidth={1} />
            {data.map((bar, index) => {
              const top = y(bar.value);
              return (
                <Rect
                  key={index}
                  x={index * slot + (slot - barWidth) / 2}
                  y={bar.value > 0 ? top : height - 2}
                  width={barWidth}
                  height={bar.value > 0 ? height - top : 2}
                  rx={Math.min(6, barWidth / 2)}
                  fill={index === selected ? color : dim}
                />
              );
            })}
            {goal && goal > 0 && max > 0 ? (
              <Line x1={0} y1={y(goal)} x2={width} y2={y(goal)} stroke={C.green} strokeWidth={1.5} strokeDasharray="5 5" />
            ) : null}
          </Svg>
        ) : null}

        {/* Tap areas over the bars */}
        <View className="absolute inset-0 flex-row">
          {data.map((_, index) => (
            <TouchableOpacity key={index} style={{ flex: 1 }} activeOpacity={1} onPress={() => setPicked(index)} />
          ))}
        </View>

        {empty ? (
          <View className="absolute inset-0 items-center justify-center" pointerEvents="none">
            <Text className="text-th-dim text-sm">{emptyText}</Text>
          </View>
        ) : null}
      </View>

      <View className="flex-row mt-2">
        {data.map((bar, index) => (
          <Text key={index} style={{ flex: 1 }} numberOfLines={1} className={`text-center text-[10px] ${index === selected ? 'text-th-text2 font-bold' : 'text-th-dim'}`}>
            {bar.label}
          </Text>
        ))}
      </View>
    </View>
  );
}
