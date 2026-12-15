import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, AppState, KeyboardAvoidingView, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar } from '@/components/Avatar';
import { ActionSheet, type SheetAction } from '@/components/chat/ActionSheet';
import { ExerciseCard, ShareCard } from '@/components/chat/Cards';
import { LibraryPicker } from '@/components/chat/LibraryPicker';
import { MessageService } from '@/services/messageService';
import { ShareService } from '@/services/shareService';
import { useExercisePicker } from '@/store/exercisePicker';
import { SocialService } from '@/services/socialService';
import type { ChatMessage, ChatState } from '@/services/types/message';
import type { PublicUser } from '@/services/types/social';
import { clock, dayLabel, sameDay } from '@/lib/chatFormat';
import { ApiError } from '@/lib/api';

import { showAlert } from '@/components/ui/Dialog';
const POLL_MS = 3500;
const EDIT_MS = 15 * 60 * 1000; // the server enforces this too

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
  const [ready, setReady] = useState(false); // false until the first view is already at the newest message
  const [error, setError] = useState('');
  const [locked, setLocked] = useState(false); // no chat is possible at all
  const [state, setState] = useState<ChatState>('OK');
  const [headerMenu, setHeaderMenu] = useState(false);
  const [menuFor, setMenuFor] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [libraryKind, setLibraryKind] = useState<'PROGRAM' | 'ROUTINE' | null>(null);
  const stick = useRef(true); // keep the view at the newest message
  const ticks = useRef(0);

  const lastId = useRef<string | null>(null);
  lastId.current = messages.length ? messages[messages.length - 1].id : null;

  // Add new messages, and replace ones we already have (so edits and deletes show up)
  const merge = useCallback((incoming: ChatMessage[]) => {
    setMessages((current) => {
      const byId = new Map(incoming.map((m) => [m.id, m]));
      const known = new Set(current.map((m) => m.id));
      const updated = current.map((m) => byId.get(m.id) ?? m);
      const fresh = incoming.filter((m) => !known.has(m.id));
      return fresh.length ? [...updated, ...fresh] : updated;
    });
  }, []);

  const loadFirst = useCallback(async () => {
    try {
      const page = await MessageService.chat(String(userId));
      setUser(page.user);
      setMessages(page.messages);
      setHasMore(page.hasMore);
      setOtherReadAt(page.otherReadAt);
      setState(page.state);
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

  // Check for new messages (and now and then for edits / deletes in the latest ones)
  const poll = useCallback(async () => {
    try {
      ticks.current += 1;
      const full = ticks.current % 4 === 0 || !lastId.current;
      const page = full ? await MessageService.chat(String(userId)) : await MessageService.chat(String(userId), { afterId: lastId.current as string });
      setOtherReadAt(page.otherReadAt);
      setState(page.state);
      if (page.messages.length > 0) {
        merge(page.messages);
        if (page.messages.some((m) => !m.mine && !m.deleted)) void MessageService.markRead(String(userId)).catch(() => {});
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) setLocked(true);
    }
  }, [userId, merge]);

  useFocusEffect(
    useCallback(() => {
      void loadFirst();
      // Back from the exercise library with something to send
      const chosen = useExercisePicker.getState().take();
      if (chosen.length > 0) {
        void (async () => {
          try {
            for (const exercise of chosen.slice(0, 5)) {
              const sent = await MessageService.sendExercise(String(userId), exercise.id);
              stick.current = true;
              merge([sent]);
            }
          } catch (e) {
            showAlert('Not sent', e instanceof ApiError ? e.message : 'Could not send the exercise');
          }
        })();
      }
      const timer = setInterval(() => {
        if (AppState.currentState === 'active') void poll();
      }, POLL_MS);
      return () => clearInterval(timer);
    }, [userId, loadFirst, poll, merge])
  );

  const older = async () => {
    if (!messages.length) return;
    stick.current = false;
    try {
      const page = await MessageService.chat(String(userId), { beforeId: messages[0].id });
      setMessages((current) => [...page.messages, ...current]);
      setHasMore(page.hasMore);
    } catch (e) {
      showAlert('Error', e instanceof ApiError ? e.message : 'Could not load older messages');
    }
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending || locked) return;
    setSending(true);
    try {
      if (editing) {
        const saved = await MessageService.edit(editing.id, body);
        merge([saved]);
        setEditing(null);
      } else {
        const sent = await MessageService.send(String(userId), body);
        stick.current = true;
        merge([sent]);
      }
      setText('');
    } catch (e) {
      showAlert(editing ? 'Not saved' : 'Not sent', e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setSending(false);
    }
  };

  const sendLibraryItem = async (kind: 'PROGRAM' | 'ROUTINE', item: { id: string; name: string }) => {
    setLibraryKind(null);
    try {
      await ShareService.send(kind, item.id, [String(userId)]);
      stick.current = true;
      await poll();
    } catch (e) {
      showAlert('Could not send', e instanceof ApiError ? e.message : 'Something went wrong');
    }
  };

  const remove = (m: ChatMessage) =>
    showAlert('Delete message?', m.kind === 'SHARE' ? 'It will be deleted for both of you and your friend can no longer open it. Anything already saved stays.' : 'It will be deleted for both of you.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await MessageService.remove(m.id);
            setMessages((current) => current.map((x) => (x.id === m.id ? { ...x, deleted: true, body: null, share: null, exercise: null, edited: false } : x)));
          } catch (e) {
            showAlert('Error', e instanceof ApiError ? e.message : 'Could not delete the message');
          }
        },
      },
    ]);

  const deleteChat = () =>
    showAlert('Delete this chat?', 'The messages are deleted for you only. Your friend keeps their copy, and a new message starts a fresh chat.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete chat',
        style: 'destructive',
        onPress: async () => {
          try {
            await MessageService.deleteChat(String(userId));
            router.back();
          } catch (e) {
            showAlert('Error', e instanceof ApiError ? e.message : 'Could not delete the chat');
          }
        },
      },
    ]);

  const unblock = async () => {
    try {
      await SocialService.unblock(String(userId));
      await loadFirst();
    } catch (e) {
      showAlert('Error', e instanceof ApiError ? e.message : 'Could not unblock');
    }
  };

  const openShare = (m: ChatMessage) => m.share?.id && router.push({ pathname: '/shared/[id]', params: { id: m.share.id } } as any);
  const openExercise = (m: ChatMessage) => m.exercise && router.push({ pathname: '/exercises/[id]', params: { id: m.exercise.id } } as any);

  const actionsFor = (m: ChatMessage): SheetAction[] => {
    const list: SheetAction[] = [];
    if (m.kind === 'TEXT') list.push({ label: 'Copy', icon: 'copy-outline', onPress: () => void Clipboard.setStringAsync(m.body ?? '') });
    if (m.kind === 'SHARE') list.push({ label: 'Open', icon: 'open-outline', onPress: () => openShare(m) });
    if (m.kind === 'EXERCISE') list.push({ label: 'Open', icon: 'open-outline', onPress: () => openExercise(m) });
    if (m.mine && m.kind === 'TEXT' && Date.now() - new Date(m.createdAt).getTime() < EDIT_MS) {
      list.push({
        label: 'Edit',
        icon: 'create-outline',
        onPress: () => {
          setEditing(m);
          setText(m.body ?? '');
        },
      });
    }
    list.push({ label: 'Forward', icon: 'arrow-redo-outline', onPress: () => router.push({ pathname: '/send-to', params: { mode: 'forward', messageId: m.id } } as any) });
    if (m.mine) list.push({ label: 'Delete', icon: 'trash-outline', danger: true, onPress: () => remove(m) });
    return list;
  };

  const openMenu = (m: ChatMessage) => {
    if (m.deleted) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setMenuFor(m);
  };

  const attachActions: SheetAction[] = [
    { label: 'Program', icon: 'albums-outline', onPress: () => setLibraryKind('PROGRAM') },
    { label: 'Routine', icon: 'barbell-outline', onPress: () => setLibraryKind('ROUTINE') },
    { label: 'Exercise', icon: 'body-outline', onPress: () => router.push({ pathname: '/exercises', params: { pick: '1' } } as any) },
  ];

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
        {!locked ? (
          <TouchableOpacity onPress={() => setHeaderMenu(true)} activeOpacity={0.8} className="w-10 h-10 rounded-full items-center justify-center ml-2">
            <Ionicons name="ellipsis-vertical" size={20} color="#91A5C0" />
          </TouchableOpacity>
        ) : null}
      </View>

      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScrollView
          ref={scroller}
          className="flex-1"
          style={{ opacity: ready ? 1 : 0 }}
          contentContainerStyle={{ padding: 16, paddingBottom: 8 }}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => {
            // Jump straight to the newest message (no scrolling animation while opening)
            if (stick.current) scroller.current?.scrollToEnd({ animated: ready });
            if (!ready && !loading) setReady(true);
          }}
        >
          {error && !loading ? <Text className="text-[#F2A0A0] text-center mt-6">{error}</Text> : null}

          {hasMore ? (
            <TouchableOpacity onPress={older} className="self-center bg-[#142238] border border-[#263B55] rounded-full px-4 py-2 mb-3">
              <Text className="text-[#8CB5EC] text-xs font-bold">Load earlier messages</Text>
            </TouchableOpacity>
          ) : null}

          {!loading && !error && messages.length === 0 ? (
            <View className="items-center mt-16">
              <Ionicons name="chatbubble-ellipses-outline" size={44} color="#344C66" />
              <Text className="text-[#91A5C0] mt-3 text-center px-6">Say hi to {name}. Tap + to send a program, a routine or an exercise.</Text>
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
                  {m.deleted ? (
                    <View className="flex-row items-center rounded-2xl px-3.5 py-2 border border-[#263B55]">
                      <Ionicons name="ban-outline" size={14} color="#7186A1" />
                      <Text className="text-[#7186A1] italic ml-2">{m.mine ? 'You deleted this message' : 'This message was deleted'}</Text>
                    </View>
                  ) : m.kind === 'SHARE' ? (
                    <ShareCard message={m} onPress={() => openShare(m)} onLongPress={() => openMenu(m)} />
                  ) : m.kind === 'EXERCISE' ? (
                    <ExerciseCard message={m} onPress={() => openExercise(m)} onLongPress={() => openMenu(m)} />
                  ) : (
                    <TouchableOpacity activeOpacity={0.85} onLongPress={() => openMenu(m)} delayLongPress={350}>
                      <View
                        style={{ maxWidth: 290 }}
                        className={`rounded-2xl px-3.5 py-2.5 ${m.mine ? 'bg-[#719AD1] rounded-br-md' : 'bg-[#142238] border border-[#263B55] rounded-bl-md'}`}
                      >
                        <Text className={`text-base ${m.mine ? 'text-[#0B1422]' : 'text-[#F1F5FB]'}`}>{m.body}</Text>
                      </View>
                    </TouchableOpacity>
                  )}
                  <Text className="text-[#566C88] text-[10px] mt-1">
                    {m.edited ? 'edited · ' : ''}
                    {clock(m.createdAt)}
                    {seen ? ' · Seen' : ''}
                  </Text>
                </View>
              </View>
            );
          })}
        </ScrollView>

        {locked || state !== 'OK' ? (
          <View className="px-5 py-4 border-t border-[#192C46] items-center">
            <Text className="text-[#91A5C0] text-center text-sm">
              {state === 'BLOCKED_BY_ME'
                ? 'You blocked this user.'
                : state === 'BLOCKED_BY_THEM'
                  ? "You can't message this person."
                  : 'You are no longer friends. Add them again to keep chatting.'}
            </Text>
            {state === 'BLOCKED_BY_ME' ? (
              <TouchableOpacity onPress={unblock} activeOpacity={0.8} className="mt-3 bg-[#192C46] border border-[#344C66] rounded-full px-5 py-2">
                <Text className="text-[#8CB5EC] font-bold text-sm">Unblock</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          <View className="border-t border-[#192C46]">
            {editing ? (
              <View className="flex-row items-center px-4 pt-3">
                <Ionicons name="create-outline" size={16} color="#8CB5EC" />
                <Text className="text-[#8CB5EC] text-xs font-bold ml-2 flex-1">Editing message</Text>
                <TouchableOpacity
                  onPress={() => {
                    setEditing(null);
                    setText('');
                  }}
                  hitSlop={10}
                >
                  <Ionicons name="close" size={20} color="#91A5C0" />
                </TouchableOpacity>
              </View>
            ) : null}
            <View className="flex-row items-end px-4 py-3">
              {!editing ? (
                <TouchableOpacity onPress={() => setAttachOpen(true)} activeOpacity={0.8} className="w-12 h-12 rounded-full bg-[#192C46] border border-[#344C66] items-center justify-center mr-2">
                  <Ionicons name="add" size={26} color="#8CB5EC" />
                </TouchableOpacity>
              ) : null}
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
                <Ionicons name={editing ? 'checkmark' : 'send'} size={20} color="#0B1422" />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>

      {!ready ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 120, alignItems: 'center' }}>
          <ActivityIndicator color="#8CB5EC" />
        </View>
      ) : null}

      <ActionSheet visible={menuFor !== null} actions={menuFor ? actionsFor(menuFor) : []} title={menuFor?.kind === 'TEXT' ? menuFor.body ?? '' : undefined} onClose={() => setMenuFor(null)} />
      <ActionSheet visible={headerMenu} actions={[{ label: 'Delete chat', icon: 'trash-outline', danger: true, onPress: deleteChat }]} onClose={() => setHeaderMenu(false)} />
      <ActionSheet visible={attachOpen} title="Send" actions={attachActions} onClose={() => setAttachOpen(false)} />
      <LibraryPicker kind={libraryKind} onPick={sendLibraryItem} onClose={() => setLibraryKind(null)} />
    </SafeAreaView>
  );
}