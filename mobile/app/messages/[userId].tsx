import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar } from '@/components/Avatar';
import { MessageService } from '@/services/messageService';
import type { ChatMessage } from '@/services/types/message';
import type { PublicUser } from '@/services/types/social';
import { clock, dayLabel, sameDay } from '@/lib/chatFormat';
import { ApiError } from '@/lib/api';

const POLL_MS = 3500;

function ShareCard({ message, onOpen }: { message: ChatMessage; onOpen: (id: string) => void }) {
  const share = message.share;
  const gone = !share || share.id === null;
  const isProgram = share?.kind === 'PROGRAM';
  return (
    <TouchableOpacity disabled={gone} onPress={() => share?.id && onOpen(share.id)} activeOpacity={0.88} style={{ width: 250 }}>
      <LinearGradient
        colors={gone ? ['#192C46', '#142238'] : isProgram ? ['#2B4C9B', '#7A3FA8'] : ['#14705A', '#2B6FA8']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ borderRadius: 20, padding: 14, overflow: 'hidden' }}
      >
        <View style={{ position: 'absolute', right: -8, bottom: -14, opacity: 0.18 }}>
          <Ionicons name={isProgram ? 'albums' : 'barbell'} size={90} color="#FFFFFF" />
        </View>
        <Text className="text-white/80 text-[10px] font-extrabold tracking-widest">{gone ? 'SHARE' : isProgram ? 'PROGRAM' : 'ROUTINE'}</Text>
        <Text className="text-white text-lg font-extrabold mt-1" numberOfLines={2}>
          {gone ? 'No longer available' : share?.title}
        </Text>
        {!gone ? (
          <Text className="text-white/85 text-xs mt-1">
            {isProgram ? `${share?.routineCount} ${share?.routineCount === 1 ? 'routine' : 'routines'} · ` : ''}
            {message.mine ? 'You shared this' : 'Tap to view and save'}
          </Text>
        ) : (
          <Text className="text-white/60 text-xs mt-1">The sender took it back</Text>
        )}
      </LinearGradient>
    </TouchableOpacity>
  );
}

export default function Chat() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const router = useRouter();
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [otherReadAt, setOtherReadAt] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [locked, setLocked] = useState(false); // not friends any more
  const stick = useRef(true); // keep the view at the newest message

  const lastId = useRef<string | null>(null);
  lastId.current = messages.length ? messages[messages.length - 1].id : null;

  const merge = useCallback((incoming: ChatMessage[]) => {
    setMessages((current) => {
      const seen = new Set(current.map((m) => m.id));
      const fresh = incoming.filter((m) => !seen.has(m.id));
      return fresh.length ? [...current, ...fresh] : current;
    });
  }, []);

  const loadFirst = useCallback(async () => {
    try {
      const page = await MessageService.chat(String(userId));
      setUser(page.user);
      setMessages(page.messages);
      setHasMore(page.hasMore);
      setOtherReadAt(page.otherReadAt);
      setError('');
      setLocked(false);
      stick.current = true;
      void MessageService.markRead(String(userId)).catch(() => {});
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) setLocked(true);
      setError(e instanceof ApiError ? e.message : 'Could not load the chat');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  // Open, then check for new messages every few seconds while this screen is showing
  useFocusEffect(
    useCallback(() => {
      void loadFirst();
      const timer = setInterval(async () => {
        if (AppState.currentState !== 'active') return;
        try {
          const page = lastId.current ? await MessageService.chat(String(userId), { afterId: lastId.current }) : await MessageService.chat(String(userId));
          setOtherReadAt(page.otherReadAt);
          if (page.messages.length > 0) {
            if (lastId.current) merge(page.messages);
            else setMessages(page.messages);
            if (page.messages.some((m) => !m.mine)) void MessageService.markRead(String(userId)).catch(() => {});
          }
        } catch (e) {
          if (e instanceof ApiError && e.status === 403) setLocked(true);
        }
      }, POLL_MS);
      return () => clearInterval(timer);
    }, [userId, loadFirst, merge])
  );

  useEffect(() => {
    if (stick.current) setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 50);
  }, [messages.length]);

  const older = async () => {
    if (!messages.length) return;
    stick.current = false;
    try {
      const page = await MessageService.chat(String(userId), { beforeId: messages[0].id });
      setMessages((current) => [...page.messages, ...current]);
      setHasMore(page.hasMore);
    } catch (e) {
      Alert.alert('Error', e instanceof ApiError ? e.message : 'Could not load older messages');
    }
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending || locked) return;
    setSending(true);
    setText('');
    try {
      const sent = await MessageService.send(String(userId), body);
      stick.current = true;
      merge([sent]);
    } catch (e) {
      setText(body);
      Alert.alert('Not sent', e instanceof ApiError ? e.message : 'Could not send the message');
    } finally {
      setSending(false);
    }
  };

  const removeMine = (m: ChatMessage) => {
    if (!m.mine || m.deleted) return;
    Alert.alert('Delete message?', 'It will be deleted for both of you.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await MessageService.remove(m.id);
            setMessages((current) => current.map((x) => (x.id === m.id ? { ...x, deleted: true, body: null, share: null } : x)));
          } catch (e) {
            Alert.alert('Error', e instanceof ApiError ? e.message : 'Could not delete the message');
          }
        },
      },
    ]);
  };

  const openShare = (id: string) => router.push({ pathname: '/shared/[id]', params: { id } } as any);
  const lastMineId = [...messages].reverse().find((m) => m.mine && !m.deleted)?.id;
  const name = user ? user.displayName || user.username : '';

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <View className="flex-row items-center px-5 pt-3 pb-2 border-b border-[#192C46]">
        <TouchableOpacity onPress={() => router.back()} activeOpacity={0.8} className="w-10 h-10 rounded-full bg-[#142238] border border-[#263B55] items-center justify-center">
          <Ionicons name="chevron-back" size={22} color="#F1F5FB" />
        </TouchableOpacity>
        {user ? (
          <TouchableOpacity onPress={() => router.push({ pathname: '/users/[id]', params: { id: user.id } })} activeOpacity={0.8} className="flex-row items-center flex-1 ml-3">
            <Avatar user={user} size={38} />
            <View className="ml-3 flex-1">
              <Text className="text-[#F1F5FB] font-bold text-base" numberOfLines={1}>
                {name}
              </Text>
              <Text className="text-[#7186A1] text-xs">@{user.username}</Text>
            </View>
          </TouchableOpacity>
        ) : (
          <View className="flex-1" />
        )}
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <ScrollView ref={scroller} className="flex-1" contentContainerStyle={{ padding: 16, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
          {loading ? <ActivityIndicator color="#8CB5EC" style={{ marginTop: 40 }} /> : null}
          {error && !loading ? <Text className="text-[#F2A0A0] text-center mt-6">{error}</Text> : null}

          {hasMore ? (
            <TouchableOpacity onPress={older} className="self-center bg-[#142238] border border-[#263B55] rounded-full px-4 py-2 mb-3">
              <Text className="text-[#8CB5EC] text-xs font-bold">Load earlier messages</Text>
            </TouchableOpacity>
          ) : null}

          {!loading && !error && messages.length === 0 ? (
            <View className="items-center mt-16">
              <Ionicons name="chatbubble-ellipses-outline" size={44} color="#344C66" />
              <Text className="text-[#91A5C0] mt-3 text-center">Say hi to {name}. Programs and routines you share with them show up here too.</Text>
            </View>
          ) : null}

          {messages.map((m, i) => {
            const prev = messages[i - 1];
            const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
            const tight = prev && !newDay && prev.mine === m.mine;
            const seen = m.id === lastMineId && otherReadAt !== null && new Date(otherReadAt).getTime() >= new Date(m.createdAt).getTime();
            return (
              <View key={m.id}>
                {newDay ? (
                  <View className="items-center my-3">
                    <Text className="text-[#7186A1] text-xs font-semibold">{dayLabel(m.createdAt)}</Text>
                  </View>
                ) : null}
                <View style={{ marginTop: tight ? 3 : 10 }} className={m.mine ? 'items-end' : 'items-start'}>
                  <TouchableOpacity activeOpacity={0.85} onLongPress={() => removeMine(m)} delayLongPress={350}>
                    {m.kind === 'SHARE' && !m.deleted ? (
                      <ShareCard message={m} onOpen={openShare} />
                    ) : m.deleted ? (
                      <View className="rounded-2xl px-3.5 py-2 border border-dashed border-[#344C66]">
                        <Text className="text-[#7186A1] italic">Message deleted</Text>
                      </View>
                    ) : (
                      <View
                        style={{ maxWidth: 290 }}
                        className={`rounded-2xl px-3.5 py-2.5 ${m.mine ? 'bg-[#719AD1] rounded-br-md' : 'bg-[#142238] border border-[#263B55] rounded-bl-md'}`}
                      >
                        <Text className={`text-base ${m.mine ? 'text-[#0B1422]' : 'text-[#F1F5FB]'}`}>{m.body}</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                  <Text className="text-[#566C88] text-[10px] mt-1">
                    {clock(m.createdAt)}
                    {seen ? ' · Seen' : ''}
                  </Text>
                </View>
              </View>
            );
          })}
        </ScrollView>

        {locked ? (
          <View className="px-5 py-4 border-t border-[#192C46]">
            <Text className="text-[#91A5C0] text-center text-sm">You can only message your friends.</Text>
          </View>
        ) : (
          <View className="flex-row items-end px-4 py-3 border-t border-[#192C46]">
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Message"
              placeholderTextColor="#7186A1"
              multiline
              maxLength={2000}
              className="flex-1 bg-[#142238] border border-[#263B55] rounded-3xl px-4 py-3 text-[#F1F5FB] text-base max-h-32"
            />
            <TouchableOpacity
              onPress={send}
              disabled={!text.trim() || sending}
              activeOpacity={0.8}
              className={`w-12 h-12 rounded-full bg-[#719AD1] items-center justify-center ml-2 ${!text.trim() || sending ? 'opacity-40' : ''}`}
            >
              <Ionicons name="send" size={20} color="#0B1422" />
            </TouchableOpacity>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}