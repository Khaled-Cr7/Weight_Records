import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { DEFAULT_ICON, IconPicker } from '@/components/IconPicker';

import { C } from '@/lib/theme';
type Props = {
  visible: boolean;
  title: string;
  submitLabel: string;
  initialName?: string;
  initialDescription?: string;
  initialIcon?: string | null;
  // Show the icon chooser (used for programs)
  withIcon?: boolean;
  onClose: () => void;
  // Should throw an Error (with a readable message) when saving fails
  onSubmit: (name: string, description: string, icon: string) => Promise<void>;
};

// Pop-up with a name, a description and (optionally) an icon, used to create and edit programs
export function NameModal({
  visible,
  title,
  submitLabel,
  initialName = '',
  initialDescription = '',
  initialIcon,
  withIcon = false,
  onClose,
  onSubmit,
}: Props) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [icon, setIcon] = useState(initialIcon ?? DEFAULT_ICON);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Start from the current values each time the pop-up opens
  useEffect(() => {
    if (visible) {
      setName(initialName);
      setDescription(initialDescription);
      setIcon(initialIcon ?? DEFAULT_ICON);
      setError(null);
      setSaving(false);
    }
  }, [visible, initialName, initialDescription, initialIcon]);

  const submit = async () => {
    if (!name.trim()) {
      setError('Name is required');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit(name.trim(), description.trim(), icon);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1 bg-black/60 justify-center px-5"
      >
        <View className="bg-th-card border border-th-line rounded-3xl p-5" style={{ maxHeight: '88%' }}>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text className="text-th-text text-xl font-bold">{title}</Text>

            <Text className="text-th-muted text-xs mt-5 mb-2">NAME</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Program name"
              placeholderTextColor={C.dim}
              maxLength={150}
              autoFocus
              className="h-12 bg-th-bg border border-th-line rounded-xl px-4 text-th-text"
            />

            <Text className="text-th-muted text-xs mt-4 mb-2">DESCRIPTION (OPTIONAL)</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="What is this program for?"
              placeholderTextColor={C.dim}
              maxLength={1000}
              multiline
              className="min-h-[72px] bg-th-bg border border-th-line rounded-xl px-4 py-3 text-th-text"
              style={{ textAlignVertical: 'top' }}
            />

            {withIcon && (
              <>
                <Text className="text-th-muted text-xs mt-4 mb-2">ICON</Text>
                <IconPicker value={icon} onChange={setIcon} />
              </>
            )}

            {error && <Text className="text-th-red text-xs mt-3">{error}</Text>}

            <View className="flex-row gap-3 mt-5">
              <TouchableOpacity
                onPress={onClose}
                disabled={saving}
                className="flex-1 h-12 rounded-xl border border-th-line items-center justify-center"
              >
                <Text className="text-th-text2 font-semibold">Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={submit}
                disabled={saving}
                className="flex-1 h-12 rounded-xl bg-th-primary items-center justify-center"
              >
                {saving ? <ActivityIndicator color={C.ink} /> : <Text className="text-th-ink font-bold">{submitLabel}</Text>}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}