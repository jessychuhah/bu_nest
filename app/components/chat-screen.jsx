"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import EmojiPicker from "emoji-picker-react";
import Image from "next/image";
import ProfileAvatar from "./profile-avatar";
import StudentProfileDialog from "./student-profile-dialog";

const chatTabs = ["Inbox", "All", "Unread", "Pending Requests", "Find Friends"];
const stickerChoices = ["💖", "🥳", "🫶", "🎓", "📚", "🚌", "🍉", "🍍", "🐻", "✨", "🙌", "🌻", "🍓", "🚀", "🎉", "❤️‍🔥"];
const chatFileAccept = "image/*,video/*,audio/*,application/pdf,text/plain,text/csv,application/msword,application/vnd.ms-excel,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation";

export default function ChatScreen({ supabase, user, profile, hasAssigned, hostel, onExplore, onHome, onProfileChange }) {
  const [filter, setFilter] = useState("All");
  const [mobileView, setMobileView] = useState("list");
  const [rooms, setRooms] = useState([]);
  const [activeRoomId, setActiveRoomId] = useState("");
  const [messages, setMessages] = useState([]);
  const [onlineFriends, setOnlineFriends] = useState([]);
  const [friendRequests, setFriendRequests] = useState([]);
  const [unreadCounts, setUnreadCounts] = useState({});
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [composerMode, setComposerMode] = useState("text");
  const [composerActionsOpen, setComposerActionsOpen] = useState(false);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [contactForm, setContactForm] = useState({ name: "", phone: "", email: "" });
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [pollVotes, setPollVotes] = useState([]);
  const [sending, setSending] = useState(false);
  const fileInputRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [presenceError, setPresenceError] = useState("");
  const [viewingProfile, setViewingProfile] = useState(null);

  const selectedRoom = rooms.find((room) => room.id === activeRoomId);
  const hostelId = hostel?.id;
  const incomingRequests = friendRequests.filter((request) => request.addressee_id === user.id && request.status === "pending");
  const outgoingRequests = friendRequests.filter((request) => request.requester_id === user.id && request.status === "pending");
  const totalUnread = Object.values(unreadCounts).reduce((total, count) => total + count, 0);
  const tabBadges = {
    Inbox: rooms.filter((room) => room.kind === "direct").reduce((total, room) => total + (unreadCounts[room.id] || 0), 0),
    Unread: totalUnread,
    "Pending Requests": incomingRequests.length,
  };
  const filteredRooms = useMemo(() => {
    const search = query.trim().toLowerCase();
    return rooms.filter((room) => {
      const matchesSearch = room.name.toLowerCase().includes(search);
      const matchesFilter = filter === "Unread"
        ? (unreadCounts[room.id] || 0) > 0
        : filter === "Inbox"
          ? room.kind === "direct"
          : true;
      return matchesSearch && matchesFilter;
    }).sort((left, right) => {
      const priority = { community: 0, hostel: 1, direct: 2 };
      return priority[left.kind] - priority[right.kind] || left.name.localeCompare(right.name);
    });
  }, [rooms, query, filter, unreadCounts]);

  const loadFriendRequests = useCallback(async () => {
    const { data, error: requestError } = await supabase
      .from("friend_requests")
      .select("id, requester_id, addressee_id, status, created_at")
      .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`)
      .order("created_at", { ascending: false });

    if (requestError) {
      setError(`Couldn't load friend requests: ${requestError.message}`);
      return;
    }

    const rows = data || [];
    const profileIds = [...new Set(rows.flatMap((row) => [row.requester_id, row.addressee_id]))];
    let profileMap = {};
    if (profileIds.length) {
      const { data: profiles, error: profileError } = await supabase
        .from("public_student_profiles")
        .select("id, full_name, avatar_url, cover_image_url, hostel_id, hostel_name, username, bio, room_number, admission_year")
        .in("id", profileIds);
      if (profileError) {
        setError(`Couldn't load student profiles: ${profileError.message}`);
        return;
      }
      profileMap = Object.fromEntries((profiles || []).map((student) => [student.id, student]));
    }
    setFriendRequests(rows.map((request) => ({
      ...request,
      requester: profileMap[request.requester_id],
      addressee: profileMap[request.addressee_id],
    })));
  }, [supabase, user.id]);

  const loadUnreadCounts = useCallback(async () => {
    const { data, error: unreadError } = await supabase.rpc("unread_chat_counts");
    if (unreadError) {
      setError(`Couldn't load unread chats: ${unreadError.message}`);
      return;
    }
    setUnreadCounts(Object.fromEntries((data || []).map((item) => [item.room_id, Number(item.unread_count)])));
  }, [supabase]);

  const loadRooms = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: roomsError } = await supabase
      .from("chat_rooms")
      .select("id, slug, name, kind, hostel_id")
      .order("kind")
      .order("name");

    if (roomsError) {
      setError(`Couldn't load chat rooms: ${roomsError.message}`);
      setLoading(false);
      return;
    }

    const availableRooms = data || [];
    const directRoomIds = availableRooms.filter((room) => room.kind === "direct").map((room) => room.id);
    let memberProfiles = {};
    if (directRoomIds.length) {
      const { data: members, error: membersError } = await supabase
        .from("chat_room_members")
        .select("room_id, user_id")
        .in("room_id", directRoomIds);
      if (membersError) {
        setError(`Couldn't load direct message members: ${membersError.message}`);
        setLoading(false);
        return;
      }

      const peerIds = [...new Set((members || []).filter((member) => member.user_id !== user.id).map((member) => member.user_id))];
      if (peerIds.length) {
        const { data: peers, error: peersError } = await supabase
          .from("public_student_profiles")
          .select("id, full_name, avatar_url, cover_image_url, hostel_name, username, bio, room_number, admission_year")
          .in("id", peerIds);
        if (peersError) {
          setError(`Couldn't load direct message profiles: ${peersError.message}`);
          setLoading(false);
          return;
        }
        const peerById = Object.fromEntries((peers || []).map((peer) => [peer.id, peer]));
        memberProfiles = Object.fromEntries((members || [])
          .filter((member) => member.user_id !== user.id)
          .map((member) => [member.room_id, peerById[member.user_id]]));
      }
    }

    const enrichedRooms = availableRooms.map((room) => room.kind === "direct"
      ? { ...room, peer: memberProfiles[room.id], name: memberProfiles[room.id]?.full_name || "Direct message" }
      : room);
    setRooms(enrichedRooms);
    const preferredSlug = hasAssigned && hostelId ? `hostel-${hostelId}` : "all-students";
    const preferredRoom = enrichedRooms.find((room) => room.slug === preferredSlug);
    setActiveRoomId((current) => enrichedRooms.some((room) => room.id === current)
      ? current
      : preferredRoom?.id || enrichedRooms[0]?.id || "");
    setLoading(false);
  }, [supabase, user.id, hasAssigned, hostelId]);

  useEffect(() => {
    let active = true;
    async function loadInitialChats() {
      await loadRooms();
      if (active) {
        await loadFriendRequests();
        await loadUnreadCounts();
      }
    }

    void loadInitialChats();
    return () => { active = false; };
  }, [loadRooms, loadFriendRequests, loadUnreadCounts]);

  useEffect(() => {
    const channel = supabase
      .channel(`bu-nest-chat-list-${user.id}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "chat_rooms",
      }, () => { void loadRooms(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [supabase, user.id, loadRooms]);

  useEffect(() => {
    if (!activeRoomId) {
      setMessages([]);
      return undefined;
    }
    let active = true;

    async function loadMessages() {
      const { data, error: messagesError } = await supabase
        .from("chat_messages")
        .select("id, room_id, sender_id, content, message_type, metadata, attachments, created_at")
        .eq("room_id", activeRoomId)
        .order("created_at", { ascending: true })
        .limit(100);

      if (!active) return;
      if (messagesError) {
        setError(`Couldn't load messages: ${messagesError.message}`);
        return;
      }

      const rows = data || [];
      const senderIds = [...new Set(rows.map((message) => message.sender_id))];
      let profileMap = {};
      if (senderIds.length) {
        const { data: profiles, error: profilesError } = await supabase
          .from("public_student_profiles")
          .select("id, full_name, avatar_url, cover_image_url, hostel_name, username, bio, room_number, admission_year")
          .in("id", senderIds);
        if (profilesError) {
          setError(`Couldn't load message profiles: ${profilesError.message}`);
          return;
        }
        profileMap = Object.fromEntries((profiles || []).map((student) => [student.id, student]));
      }

      const enrichedMessages = rows.map((message) => ({
        ...message,
        author: profileMap[message.sender_id] || { id: message.sender_id, full_name: "Student" },
      }));
      setMessages(enrichedMessages);

      const pollIds = enrichedMessages.filter((message) => message.message_type === "poll").map((message) => message.id);
      if (pollIds.length) {
        const { data: votes, error: votesError } = await supabase.from("chat_poll_votes")
          .select("message_id, user_id, option_index")
          .in("message_id", pollIds);
        if (votesError) setError(`Couldn't load poll votes: ${votesError.message}`);
        else setPollVotes(votes || []);
      } else {
        setPollVotes([]);
      }

      const { error: readError } = await supabase.from("chat_room_reads").upsert(
        { room_id: activeRoomId, user_id: user.id, last_read_at: new Date().toISOString() },
        { onConflict: "room_id,user_id" },
      );
      if (readError) setError(`Couldn't mark this chat as read: ${readError.message}`);
      await loadUnreadCounts();
    }

    void loadMessages();
    const channel = supabase
      .channel(`chat-room-${activeRoomId}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "chat_messages",
        filter: `room_id=eq.${activeRoomId}`,
      }, () => { void loadMessages(); })
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "chat_poll_votes",
      }, () => { void loadMessages(); })
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setError("Live chat disconnected. Check your Supabase Realtime setup.");
        }
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [supabase, activeRoomId, user.id, loadUnreadCounts]);

  useEffect(() => {
    if (!profile?.is_online_visible || !profile?.full_name) {
      setOnlineFriends([]);
      setPresenceError("");
      return undefined;
    }

    let active = true;
    const channel = supabase
      .channel("bu-nest-online", { config: { private: true, presence: { key: user.id } } })
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        const uniqueStudents = new Map();
        Object.values(state).flat().forEach((presence) => {
          if (presence.id && presence.id !== user.id && presence.is_online_visible) {
            uniqueStudents.set(presence.id, presence);
          }
        });
        if (active) setOnlineFriends([...uniqueStudents.values()]);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          const { error: trackError } = await channel.track({
            id: user.id,
            full_name: profile.full_name,
            username: profile.username,
            avatar_url: profile.avatar_url,
            bio: profile.bio,
            hostel_name: profile.hostel_name,
            room_number: profile.room_number,
            admission_year: profile.admission_year,
            is_online_visible: true,
          });
          if (active && trackError) setPresenceError(`Couldn't publish online status: ${trackError.message}`);
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          if (active) setPresenceError("Online students are unavailable. Check your Supabase Realtime presence policy.");
        }
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [supabase, user.id, profile?.full_name, profile?.username, profile?.avatar_url, profile?.bio, profile?.room_number, profile?.admission_year, profile?.hostel_name, profile?.is_online_visible]);

  useEffect(() => {
    const channel = supabase
      .channel(`bu-nest-friend-requests-${user.id}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "friend_requests",
      }, () => { void loadFriendRequests(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [supabase, user.id, loadFriendRequests]);

  async function postChatMessage({ messageType, content, metadata = {}, files = [] }) {
    if (!selectedRoom || sending) return;
    setSending(true);
    setError("");
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw new Error(`Couldn't verify your sign-in: ${sessionError.message}`);
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Your session expired. Sign in again.");

      const form = new FormData();
      form.append("roomId", selectedRoom.id);
      form.append("content", content);
      form.append("messageType", messageType);
      form.append("metadata", JSON.stringify(metadata));
      files.forEach((file) => form.append("files", file));
      const response = await fetch("/api/chat/messages", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      let result;
      try {
        result = await response.json();
      } catch {
        throw new Error("The server returned an invalid chat response.");
      }
      if (!response.ok) throw new Error(result.error || "Couldn't send this chat message.");

      setDraft("");
      setSelectedFiles([]);
      setContactForm({ name: "", phone: "", email: "" });
      setPollQuestion("");
      setPollOptions(["", ""]);
      setComposerMode("text");
      setComposerActionsOpen(false);
      setEmojiPickerOpen(false);
    } catch (sendError) {
      setError(`Message wasn't sent: ${sendError.message}`);
    } finally {
      setSending(false);
    }
  }

  function sendMessage(event) {
    event.preventDefault();
    if (composerMode === "contact") {
      void postChatMessage({ messageType: "contact", content: "", metadata: contactForm, files: selectedFiles });
      return;
    }
    if (composerMode === "poll") {
      const options = pollOptions.map((option) => option.trim()).filter(Boolean);
      void postChatMessage({ messageType: "poll", content: pollQuestion.trim(), metadata: { options }, files: selectedFiles });
      return;
    }
    const messageType = composerMode === "question" ? "question" : selectedFiles.length ? "attachment" : "text";
    void postChatMessage({ messageType, content: draft.trim(), files: selectedFiles });
  }

  function handleFileSelection(event) {
    const files = Array.from(event.target.files || []);
    if (files.length > 8) {
      setError("Share no more than 8 files in one message.");
      event.target.value = "";
      return;
    }
    setSelectedFiles(files);
    setComposerMode("text");
    setComposerActionsOpen(false);
    event.target.value = "";
  }

  async function castPollVote(messageId, optionIndex) {
    setError("");
    const { data, error: voteError } = await supabase.from("chat_poll_votes")
      .upsert({
        message_id: messageId,
        user_id: user.id,
        option_index: optionIndex,
        voted_at: new Date().toISOString(),
      }, { onConflict: "message_id,user_id" })
      .select("message_id, user_id, option_index")
      .single();
    if (voteError) {
      setError(`Couldn't submit your poll vote: ${voteError.message}`);
      return;
    }
    setPollVotes((current) => [
      ...current.filter((vote) => !(vote.message_id === messageId && vote.user_id === user.id)),
      data,
    ]);
  }

  async function sendFriendRequest(addresseeId) {
    setError("");
    const { error: requestError } = await supabase.rpc("send_friend_request", { p_addressee_id: addresseeId });
    if (requestError) {
      setError(`Friend request wasn't sent: ${requestError.message}`);
      return;
    }
    await loadFriendRequests();
  }

  async function respondToFriendRequest(requestId, status) {
    setError("");
    const { error: responseError } = await supabase
      .from("friend_requests")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", requestId);
    if (responseError) {
      setError(`Couldn't ${status} this request: ${responseError.message}`);
      return;
    }
    await loadFriendRequests();
  }

  async function togglePresence() {
    const isOnlineVisible = !profile.is_online_visible;
    const { error: updateError } = await supabase
      .from("student_profiles")
      .update({ is_online_visible: isOnlineVisible })
      .eq("id", user.id);
    if (updateError) {
      setError(`Couldn't update online visibility: ${updateError.message}`);
      return;
    }
    onProfileChange({ ...profile, is_online_visible: isOnlineVisible });
  }

  function chooseTab(tab) {
    setFilter(tab);
    setMobileView("list");
    setQuery("");
    if (tab === "Inbox") {
      setActiveRoomId(rooms.find((room) => room.kind === "direct")?.id || "");
    } else if (tab === "Unread") {
      setActiveRoomId(rooms.find((room) => (unreadCounts[room.id] || 0) > 0)?.id || "");
    } else if (tab === "All" && !rooms.some((room) => room.id === activeRoomId)) {
      setActiveRoomId(rooms.find((room) => room.slug === "all-students")?.id || rooms[0]?.id || "");
    }
  }

  const relationshipByUserId = useMemo(() => {
    const result = {};
    friendRequests.forEach((request) => {
      if (request.requester_id === user.id) result[request.addressee_id] = request.status === "accepted" ? "friend" : request.status;
      if (request.addressee_id === user.id) result[request.requester_id] = request.status === "accepted" ? "friend" : request.status === "pending" ? "incoming" : request.status;
    });
    return result;
  }, [friendRequests, user.id]);

  const canSend = Boolean(selectedRoom && !sending && (
    composerMode === "contact"
      ? contactForm.name.trim() && contactForm.phone.trim()
      : composerMode === "poll"
        ? pollQuestion.trim() && pollOptions.filter((option) => option.trim()).length >= 2
        : composerMode === "sticker"
          ? false
          : draft.trim() || selectedFiles.length
  ));

  function openStudentProfile(student) {
    if (student?.id) setViewingProfile(student.id === user.id ? profile : student);
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-68px)] w-full max-w-[1600px] flex-col bg-white shadow-xl lg:h-[calc(100vh-68px)] lg:min-h-[650px] lg:flex-row">
      <aside className="hidden shrink-0 flex-col bg-[#071a33] p-3 text-white lg:flex lg:w-[205px]">
        <h1 className="px-2 py-2 text-lg font-bold">▢ Chat Rooms</h1>
        <ChatTabButtons active={filter} onSelect={chooseTab} vertical badges={tabBadges} />
        <div className="my-3 border-t border-white/20 pt-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-300">Hostel chats</p>
          {rooms.filter((room) => room.kind === "hostel").map((room) => (
            <button key={room.id} type="button" onClick={() => { setActiveRoomId(room.id); setMobileView("chat"); }} className={`flex w-full items-center gap-2 rounded-lg p-2 text-left ${activeRoomId === room.id ? "bg-white/15" : "hover:bg-white/10"}`}>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10">🏘</span>
              <span className="min-w-0"><strong className="block truncate text-[11px]">{room.name}</strong><small className="text-[9px] text-slate-300">{room.hostel_id === hostelId ? "Your hostel" : "Hostel chat"}</small></span>
            </button>
          ))}
          {!rooms.some((room) => room.kind === "hostel") && <p className="rounded-lg bg-white/5 p-2 text-[10px] leading-relaxed text-slate-300">Hostel chat appears after a booking is approved.</p>}
        </div>
        <div className="mt-auto rounded-lg bg-white/5 p-3 text-xs text-slate-200"><span className="text-lg">🚀</span><strong className="ml-2">Stay connected</strong><small className="mt-1 block text-[10px]">Chat · Share · Belong</small></div>
      </aside>

      <nav aria-label="Chat sections" className="sticky top-0 z-10 flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 bg-white p-2 lg:hidden">
        <ChatTabButtons active={filter} onSelect={chooseTab} badges={tabBadges} />
      </nav>
      {error && <p role="alert" className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-800">{error}</p>}

      {filter === "Find Friends" ? (
        <section className="min-h-[65vh] flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-4xl">
            <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div><h2 className="text-xl font-bold text-slate-900">Find friends</h2><p className="mt-1 text-xs text-slate-500">Students currently online on BU Nest, with their hostel shown below.</p></div>
              <input aria-label="Search online students" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search students..." className="h-10 w-full rounded-full border border-slate-200 px-4 text-xs sm:max-w-xs" />
            </header>
            {!profile.is_online_visible && <p className="mb-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">You’re appearing offline. Turn visibility on to see and be seen by online students.</p>}
            {presenceError && <p role="alert" className="mb-3 rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{presenceError}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              {onlineFriends.filter((friend) => friend.full_name?.toLowerCase().includes(query.toLowerCase())).map((friend) => {
                const relation = relationshipByUserId[friend.id];
                return (
                  <article key={friend.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-card">
                    <button type="button" onClick={() => openStudentProfile(friend)} aria-label={`View ${friend.full_name}'s profile`}><ProfileAvatar name={friend.full_name} src={friend.avatar_url} size="h-14 w-14" /></button>
                    <div className="min-w-0 flex-1"><button type="button" onClick={() => openStudentProfile(friend)} className="block max-w-full truncate text-left text-sm font-bold text-slate-900 hover:text-blue-800">{friend.full_name}</button><span className="mt-1 block truncate text-[10px] font-semibold text-blue-800">@{friend.username || "student"}</span><span className="mt-1 block truncate text-xs text-slate-500">{friend.hostel_name || "Busitema student"}</span><span className="mt-1 block text-[10px] font-semibold text-emerald-700">● Online</span></div>
                    <button type="button" disabled={["pending", "friend", "incoming"].includes(relation)} onClick={() => relation === "incoming" ? respondToFriendRequest(friendRequests.find((request) => request.requester_id === friend.id && request.addressee_id === user.id)?.id, "accepted") : sendFriendRequest(friend.id)} className="shrink-0 rounded-lg bg-gold px-3 py-2 text-xs font-bold text-navy disabled:cursor-default disabled:bg-slate-100 disabled:text-slate-500">
                      {relation === "friend" ? "Friends" : relation === "pending" ? "Requested" : relation === "incoming" ? "Accept" : "Request"}
                    </button>
                  </article>
                );
              })}
            </div>
            {!onlineFriends.length && !presenceError && <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500">{profile.is_online_visible ? "No other students are online right now. Check back soon." : "Turn on online visibility to see students who are online."}</p>}
          </div>
        </section>
      ) : filter === "Pending Requests" ? (
        <section className="min-h-[65vh] flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-4xl">
            <h2 className="text-xl font-bold text-slate-900">Pending friend requests</h2>
            <p className="mt-1 text-xs text-slate-500">Review requests from other BU Nest students.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {incomingRequests.map((request) => <FriendRequestCard key={request.id} request={request} onRespond={respondToFriendRequest} onProfileOpen={openStudentProfile} />)}
            </div>
            {!incomingRequests.length && <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500">You don&apos;t have any pending requests.</p>}
            {outgoingRequests.length > 0 && <div className="mt-6"><h3 className="text-sm font-bold text-slate-800">Sent requests</h3><div className="mt-2 grid gap-2 sm:grid-cols-2">{outgoingRequests.map((request) => <article key={request.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3"><button type="button" onClick={() => openStudentProfile(request.addressee)}><ProfileAvatar name={request.addressee?.full_name} src={request.addressee?.avatar_url} size="h-10 w-10" /></button><div><button type="button" onClick={() => openStudentProfile(request.addressee)} className="block text-left text-xs font-bold">{request.addressee?.full_name || "BU Nest student"}</button><span className="text-[10px] text-slate-500">@{request.addressee?.username || "student"} · {request.addressee?.hostel_name || "Hostel not listed"} · Request sent</span></div></article>)}</div></div>}
          </div>
        </section>
      ) : (
        <>
          <section className={`min-h-[320px] shrink-0 flex-col border-r border-slate-200 lg:flex lg:w-[285px] ${mobileView === "chat" ? "hidden" : "flex"}`}>
            <div className="flex gap-2 border-b border-slate-100 p-3">
              <input aria-label="Search chats" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search chats..." className="h-10 min-w-0 flex-1 rounded-full border border-slate-200 px-4 text-xs outline-none focus:border-blue-400" />
              <button type="button" onClick={() => chooseTab(filter === "Unread" ? "All" : "Unread")} aria-label="Show unread chats" className="h-10 w-10 rounded-full border border-slate-200 text-slate-600 hover:bg-slate-100">☷</button>
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              <h2 className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">{filter === "All" ? "All chats" : filter}</h2>
              {loading ? <p className="p-4 text-xs text-slate-500">Loading chats…</p> : filteredRooms.length ? filteredRooms.map((room, index) => (
                <div key={room.id}>
                  {(filteredRooms[index - 1]?.kind !== room.kind) && <h3 className="px-2 pb-1 pt-3 text-[10px] font-bold text-slate-400">{room.kind === "community" ? "Community chats" : room.kind === "hostel" ? "Hostel chats" : "Direct messages"}</h3>}
                  <button type="button" onClick={() => { setActiveRoomId(room.id); setMobileView("chat"); }} className={`flex w-full items-center gap-3 rounded-xl p-2.5 text-left transition ${activeRoomId === room.id ? "bg-blue-50" : "hover:bg-slate-50"}`}>
                    {room.kind === "direct" ? <ProfileAvatar name={room.peer?.full_name} src={room.peer?.avatar_url} size="h-11 w-11" /> : <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-xl ${room.kind === "hostel" ? "bg-amber-100" : "bg-slate-100"}`}>{room.kind === "hostel" ? "🏘" : "👥"}</span>}
                    <span className="min-w-0 flex-1"><strong className="block truncate text-xs text-slate-900">{room.name}</strong><span className="mt-1 block truncate text-[10px] text-slate-500">{room.kind === "hostel" ? "Hostel chat" : room.kind === "direct" ? `@${room.peer?.username || "student"} · Direct message` : "Student community"}</span></span>
                    {(unreadCounts[room.id] || 0) > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-rose-600 px-1 text-[9px] text-white">{unreadCounts[room.id]}</span>}
                  </button>
                </div>
              )) : <p className="p-4 text-xs text-slate-500">{filter === "Unread" ? "You're all caught up." : filter === "Inbox" ? "No direct messages yet. Find a friend and start a conversation." : "No chat rooms available."}</p>}
            </div>
          </section>

          <section className={`min-h-[500px] min-w-0 flex-1 flex-col ${mobileView === "chat" ? "flex" : "hidden"} lg:flex`}>
            <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-3 py-3 sm:px-4">
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <button type="button" onClick={() => setMobileView("list")} aria-label="Back to chat list" className="rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden">←</button>
                {selectedRoom?.kind === "direct" ? <button type="button" onClick={() => openStudentProfile(selectedRoom.peer)} aria-label="View student profile"><ProfileAvatar name={selectedRoom.peer?.full_name} src={selectedRoom.peer?.avatar_url} size="h-10 w-10" /></button> : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-100 text-xl">{selectedRoom?.kind === "hostel" ? "🏘" : "👥"}</span>}
                <div className="min-w-0"><h2 className="truncate text-sm font-bold text-slate-900">{selectedRoom?.name || "Select a chat"}</h2><p className="text-[10px] text-slate-500">{selectedRoom?.kind === "hostel" ? "Approved residents and hostel staff" : selectedRoom?.kind === "direct" ? `@${selectedRoom.peer?.username || "student"} · ${selectedRoom.peer?.hostel_name || "BU Nest student"}` : "BU Nest student community"}</p></div>
              </div>
              <button type="button" onClick={togglePresence} className="shrink-0 rounded-full border border-slate-200 px-2.5 py-2 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 sm:px-3">
                {profile.is_online_visible ? "● Online" : "○ Appear online"}
              </button>
            </header>
            {selectedRoom && <div className="flex items-center gap-2 border-b border-blue-100 bg-blue-50 px-4 py-2 text-[10px] text-blue-900"><span aria-hidden="true">📌</span><p><strong>Chat reminder:</strong> Keep conversations respectful and don’t share private account information.</p></div>}
            <div className="flex-1 space-y-3 overflow-y-auto bg-[#fbfcfe] p-4 sm:p-6">
              {messages.map((message) => {
                const mine = message.sender_id === user.id;
                const messagePollVotes = pollVotes.filter((vote) => vote.message_id === message.id);
                return (
                  <div key={message.id} className={`flex items-end gap-2 ${mine ? "justify-end" : ""}`}>
                    {!mine && <button type="button" onClick={() => openStudentProfile(message.author)} aria-label={`View ${message.author.full_name}'s profile`}><ProfileAvatar name={message.author.full_name} src={message.author.avatar_url} size="h-9 w-9" /></button>}
                    <article className={`max-w-[84%] rounded-2xl px-3 py-2 shadow-sm ${mine ? "rounded-br-sm bg-blue-100" : "rounded-bl-sm border border-slate-100 bg-white"}`}>
                      <button type="button" onClick={() => openStudentProfile(message.author)} className={`mb-1 block max-w-full truncate text-[10px] font-bold ${mine ? "text-right text-blue-800" : "text-blue-800"}`}>{message.author.full_name} <span className="font-medium text-slate-500">@{message.author.username || "student"}</span></button>
                      {message.message_type === "poll" && <PollMessage message={message} votes={messagePollVotes} userId={user.id} onVote={castPollVote} />}
                      {message.message_type === "contact" && <SharedContact contact={message.metadata} />}
                      {message.message_type === "question" && <p className="whitespace-pre-line break-words rounded-lg bg-amber-50 p-2 text-xs font-semibold leading-relaxed text-slate-800">❓ {message.content}</p>}
                      {message.message_type === "sticker" && <p className="py-1 text-5xl" aria-label="Sticker">{message.content}</p>}
                      {["text", "attachment"].includes(message.message_type) && message.content !== "Shared attachments" && <p className="whitespace-pre-line break-words text-xs leading-relaxed text-slate-800">{message.content}</p>}
                      {message.attachments?.length > 0 && <div className="mt-2 grid gap-2">{message.attachments.map((attachment) => <ChatAttachment key={attachment.id} supabase={supabase} attachment={attachment} />)}</div>}
                      <span className="mt-1 block text-right text-[9px] text-slate-400">{new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}{mine ? "  ✓" : ""}</span>
                    </article>
                  </div>
                );
              })}
              {!messages.length && selectedRoom && <p className="m-auto max-w-xs rounded-xl bg-white p-5 text-center text-sm text-slate-500 shadow-card">No messages here yet. Start the conversation.</p>}
              {!selectedRoom && <p className="m-auto max-w-xs rounded-xl bg-white p-5 text-center text-sm text-slate-500 shadow-card">Choose a chat room to get started.</p>}
            </div>
            <div className="relative border-t border-slate-100 bg-white">
              {(composerActionsOpen || emojiPickerOpen || composerMode === "sticker") && <div className="absolute bottom-full left-3 z-20 mb-2 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                {composerActionsOpen && <div className="grid min-w-52 gap-1">
                  <button type="button" onClick={() => fileInputRef.current?.click()} className="rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100">📎 &nbsp; Files, images, video, audio</button>
                  <button type="button" onClick={() => { setComposerMode("contact"); setComposerActionsOpen(false); setEmojiPickerOpen(false); }} className="rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100">👤 &nbsp; Share a contact</button>
                  <button type="button" onClick={() => { setComposerMode("poll"); setComposerActionsOpen(false); setEmojiPickerOpen(false); }} className="rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100">📊 &nbsp; Create a poll</button>
                  <button type="button" onClick={() => { setComposerMode("question"); setComposerActionsOpen(false); setEmojiPickerOpen(false); }} className="rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100">❓ &nbsp; Ask a question</button>
                  <button type="button" onClick={() => { setComposerMode("sticker"); setComposerActionsOpen(false); setEmojiPickerOpen(false); }} className="rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100">✨ &nbsp; Choose a sticker</button>
                </div>}
                {emojiPickerOpen && <EmojiPicker height={360} width={320} lazyLoadEmojis onEmojiClick={(emojiData) => {
                  if (composerMode === "poll") setPollQuestion((current) => `${current}${emojiData.emoji}`);
                  else setDraft((current) => `${current}${emojiData.emoji}`);
                  setEmojiPickerOpen(false);
                }} />}
                {composerMode === "sticker" && <div className="grid w-64 grid-cols-4 gap-2">
                  <p className="col-span-4 flex items-center justify-between text-xs font-bold"><span>Choose a sticker</span><button type="button" aria-label="Close stickers" onClick={() => setComposerMode("text")}>×</button></p>
                  {stickerChoices.map((sticker, index) => <button key={`${sticker}-${index}`} type="button" aria-label={`Send ${sticker} sticker`} onClick={() => { void postChatMessage({ messageType: "sticker", content: sticker }); }} className="rounded-lg bg-slate-50 py-2 text-3xl hover:bg-blue-50">{sticker}</button>)}
                </div>}
              </div>}
              {selectedFiles.length > 0 && <div className="flex flex-wrap gap-2 px-3 pt-3 sm:px-5">
                {selectedFiles.map((file, index) => <span key={`${file.name}-${index}`} className="flex max-w-full items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-[10px] text-slate-700"><span className="max-w-48 truncate">{file.name}</span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => setSelectedFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))} className="font-bold">×</button></span>)}
              </div>}
              <form onSubmit={sendMessage} className="flex flex-wrap items-center gap-2 p-3 sm:px-5">
                <input ref={fileInputRef} type="file" accept={chatFileAccept} multiple onChange={handleFileSelection} className="hidden" />
                {composerMode === "contact" && <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-3">
                  <input aria-label="Contact name" value={contactForm.name} onChange={(event) => setContactForm((current) => ({ ...current, name: event.target.value }))} placeholder="Contact name" maxLength={120} className="h-10 min-w-0 rounded-lg border border-slate-200 px-3 text-xs" />
                  <input aria-label="Contact phone" value={contactForm.phone} onChange={(event) => setContactForm((current) => ({ ...current, phone: event.target.value }))} placeholder="Phone number" maxLength={32} className="h-10 min-w-0 rounded-lg border border-slate-200 px-3 text-xs" />
                  <input aria-label="Contact email" type="email" value={contactForm.email} onChange={(event) => setContactForm((current) => ({ ...current, email: event.target.value }))} placeholder="Email (optional)" maxLength={254} className="h-10 min-w-0 rounded-lg border border-slate-200 px-3 text-xs" />
                </div>}
                {composerMode === "poll" && <div className="grid w-full gap-2">
                  <input aria-label="Poll question" value={pollQuestion} onChange={(event) => setPollQuestion(event.target.value)} placeholder="Ask a question..." maxLength={4000} className="h-10 min-w-0 rounded-lg border border-slate-200 px-3 text-xs" />
                  {pollOptions.map((option, index) => <div key={index} className="flex gap-2">
                    <input aria-label={`Poll option ${index + 1}`} value={option} onChange={(event) => setPollOptions((current) => current.map((item, optionIndex) => optionIndex === index ? event.target.value : item))} placeholder={`Option ${index + 1}`} maxLength={100} className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-xs" />
                    {pollOptions.length > 2 && <button type="button" aria-label={`Remove poll option ${index + 1}`} onClick={() => setPollOptions((current) => current.filter((_, optionIndex) => optionIndex !== index))} className="rounded-lg px-2 text-slate-500 hover:bg-slate-100">×</button>}
                  </div>)}
                  {pollOptions.length < 6 && <button type="button" onClick={() => setPollOptions((current) => [...current, ""])} className="justify-self-start text-xs font-semibold text-blue-800">+ Add option</button>}
                </div>}
                {composerMode !== "contact" && composerMode !== "poll" && <input aria-label={composerMode === "question" ? "Type a question" : "Type a message"} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={!selectedRoom ? "Select a room first" : composerMode === "question" ? "Type your question..." : "Type a message..."} disabled={!selectedRoom || composerMode === "sticker"} className="h-11 min-w-0 flex-1 rounded-full border border-slate-200 px-4 text-xs outline-none focus:border-blue-400 disabled:bg-slate-50" />}
                <div className="ml-auto flex items-center gap-1">
                  <button type="button" onClick={() => { setComposerActionsOpen((open) => !open); setEmojiPickerOpen(false); if (composerMode === "sticker") setComposerMode("text"); }} aria-label="Share files or more" disabled={!selectedRoom} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-lg text-slate-600 hover:bg-slate-100 disabled:opacity-50">📎</button>
                  <button type="button" onClick={() => { setEmojiPickerOpen((open) => !open); setComposerActionsOpen(false); if (composerMode === "sticker") setComposerMode("text"); }} aria-label="Choose emoji" disabled={!selectedRoom} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-lg text-slate-600 hover:bg-slate-100 disabled:opacity-50">😊</button>
                  {composerMode !== "text" && <button type="button" onClick={() => setComposerMode("text")} aria-label="Cancel message type" className="grid h-10 w-8 place-items-center text-slate-500">×</button>}
                  <button type="submit" aria-label="Send message" disabled={!canSend} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-navy text-lg text-white hover:bg-blue-950 disabled:opacity-50">{sending ? "…" : "➤"}</button>
                </div>
              </form>
            </div>
            <footer className="grid grid-cols-2 gap-2 bg-navy p-3 sm:grid-cols-4">
              <button type="button" onClick={() => chooseTab("Find Friends")} className="rounded-full border border-white/50 px-3 py-2 text-[10px] font-semibold text-white hover:bg-white/10">👥 &nbsp; Find Friends</button>
              <button type="button" onClick={() => hasAssigned ? chooseTab("All") : onExplore()} className="rounded-full border border-white/50 px-3 py-2 text-[10px] font-semibold text-white hover:bg-white/10">⌂ &nbsp; {hasAssigned ? "Hostel chats" : "Explore Hostels"}</button>
              <button type="button" onClick={onExplore} className="rounded-full border border-white/50 px-3 py-2 text-[10px] font-semibold text-white hover:bg-white/10">▦ &nbsp; View Hostels</button>
              <button type="button" onClick={onHome} className="rounded-full border border-white/50 px-3 py-2 text-[10px] font-semibold text-white hover:bg-white/10">? &nbsp; Need Help?</button>
            </footer>
          </section>
        </>
      )}

      {filter === "Find Friends" && (
        <div className="border-t border-slate-100 bg-white px-4 py-2 text-[10px] text-slate-500 lg:hidden">
          Online visibility: <strong>{profile.is_online_visible ? "on" : "off"}</strong>. You can change this in any chat.
        </div>
      )}
      {viewingProfile && <StudentProfileDialog
        profile={viewingProfile}
        supabase={supabase}
        isOwnProfile={viewingProfile.id === user.id}
        onProfileChange={(updated) => {
          if (updated.id === user.id) onProfileChange(updated);
          setViewingProfile(updated);
        }}
        onClose={() => setViewingProfile(null)}
      />}
    </main>
  );
}

function ChatTabButtons({ active, onSelect, vertical = false, badges = {} }) {
  return (
    <div className={vertical ? "grid grid-cols-1 gap-1" : "flex min-w-max gap-1"}>
      {chatTabs.map((tab) => <button key={tab} type="button" aria-current={active === tab ? "page" : undefined} onClick={() => onSelect(tab)} className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold transition ${active === tab ? "bg-gold text-navy" : vertical ? "text-slate-200 hover:bg-white/10" : "text-slate-600 hover:bg-slate-100"}`}><span>{tab === "Inbox" ? "✉" : tab === "All" ? "👥" : tab === "Unread" ? "♟" : tab === "Pending Requests" ? "♧" : "⌕"} &nbsp; {tab === "All" ? "All Chats" : tab}</span>{badges[tab] > 0 && <span className={`grid h-5 min-w-5 place-items-center rounded-full px-1 text-[9px] ${active === tab ? "bg-navy text-white" : "bg-rose-600 text-white"}`}>{badges[tab]}</span>}</button>)}
    </div>
  );
}

function FriendRequestCard({ request, onRespond, onProfileOpen }) {
  const student = request.requester;
  return (
    <article className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-card">
      <button type="button" onClick={() => onProfileOpen(student)} aria-label={`View ${student?.full_name || "student"}'s profile`}><ProfileAvatar name={student?.full_name} src={student?.avatar_url} size="h-12 w-12" /></button>
      <div className="min-w-0 flex-1"><button type="button" onClick={() => onProfileOpen(student)} className="block max-w-full truncate text-left text-sm font-bold text-slate-900">{student?.full_name || "BU Nest student"}</button><span className="mt-1 block truncate text-[10px] font-semibold text-blue-800">@{student?.username || "student"}</span><span className="mt-1 block truncate text-xs text-slate-500">{student?.hostel_name || "Hostel not listed"}</span></div>
      <div className="flex gap-1.5"><button type="button" onClick={() => onRespond(request.id, "declined")} className="rounded-md border border-slate-300 px-2.5 py-2 text-[10px] font-semibold text-slate-600">Decline</button><button type="button" onClick={() => onRespond(request.id, "accepted")} className="rounded-md bg-gold px-2.5 py-2 text-[10px] font-bold text-navy">Accept</button></div>
    </article>
  );
}

function PollMessage({ message, votes, userId, onVote }) {
  const options = Array.isArray(message.metadata?.options) ? message.metadata.options : [];
  const ownVote = votes.find((vote) => vote.user_id === userId);
  if (!options.length) return <p className="text-xs text-slate-500">This poll has no options.</p>;

  return (
    <div className="min-w-52 space-y-2">
      <p className="whitespace-pre-line break-words text-xs font-semibold leading-relaxed text-slate-800">{message.content}</p>
      {options.map((option, index) => {
        const count = votes.filter((vote) => vote.option_index === index).length;
        const percentage = votes.length ? Math.round((count / votes.length) * 100) : 0;
        const selected = ownVote?.option_index === index;
        return (
          <button key={`${option}-${index}`} type="button" aria-pressed={selected} onClick={() => onVote(message.id, index)} className={`relative block w-full overflow-hidden rounded-lg border px-3 py-2 text-left text-xs ${selected ? "border-blue-500" : "border-slate-200"}`}>
            <span className="absolute inset-y-0 left-0 bg-blue-100/70" style={{ width: `${percentage}%` }} />
            <span className="relative flex justify-between gap-3"><span>{option}</span><span>{percentage}% · {count}</span></span>
          </button>
        );
      })}
      <p className="text-[10px] text-slate-500">{votes.length} {votes.length === 1 ? "vote" : "votes"}{ownVote ? " · You can change your vote" : ""}</p>
    </div>
  );
}

function SharedContact({ contact }) {
  const name = typeof contact?.name === "string" ? contact.name : "Contact";
  const phone = typeof contact?.phone === "string" ? contact.phone : "";
  const email = typeof contact?.email === "string" ? contact.email : "";
  return (
    <div className="min-w-48 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <strong className="block text-xs text-slate-900">{name}</strong>
      {phone && <a href={`tel:${phone}`} className="mt-1 block text-xs text-blue-800">{phone}</a>}
      {email && <a href={`mailto:${email}`} className="mt-1 block break-all text-xs text-blue-800">{email}</a>}
    </div>
  );
}

function ChatAttachment({ supabase, attachment }) {
  const [objectUrl, setObjectUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }, [objectUrl]);

  async function loadFile() {
    setLoading(true);
    setError("");
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw new Error(`Couldn't verify your sign-in: ${sessionError.message}`);
      const token = data.session?.access_token;
      if (!token) throw new Error("Your session expired. Sign in again.");
      const response = await fetch(`/api/chat/files/${encodeURIComponent(attachment.id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        let result;
        try {
          result = await response.json();
        } catch {
          result = null;
        }
        throw new Error(result?.error || "Couldn't download this file.");
      }
      setObjectUrl(URL.createObjectURL(await response.blob()));
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }

  const mimeType = attachment.mimeType || "";
  const isImage = mimeType.startsWith("image/");
  const isVideo = mimeType.startsWith("video/");
  const isAudio = mimeType.startsWith("audio/");
  const size = Number(attachment.sizeBytes);
  const sizeLabel = size >= 1048576 ? `${(size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`;

  return (
    <div className="max-w-full rounded-lg border border-slate-200 bg-white p-2">
      {!objectUrl ? (
        <button type="button" onClick={loadFile} disabled={loading} className="flex max-w-full items-center gap-2 text-left text-xs text-blue-800 disabled:opacity-60">
          <span aria-hidden="true">{isImage ? "🖼" : isVideo ? "🎞" : isAudio ? "🎵" : "📄"}</span>
          <span className="min-w-0"><span className="block max-w-56 truncate font-semibold">{attachment.name}</span><span className="text-[10px] text-slate-500">{loading ? "Loading…" : sizeLabel}</span></span>
        </button>
      ) : isImage ? (
        <a href={objectUrl} target="_blank" rel="noreferrer"><Image src={objectUrl} alt={attachment.name} width={720} height={480} unoptimized className="h-auto max-h-72 max-w-full rounded object-contain" /></a>
      ) : isVideo ? (
        <video controls preload="metadata" className="max-h-72 max-w-full rounded"><source src={objectUrl} type={mimeType} />Your browser can&apos;t play this video.</video>
      ) : isAudio ? (
        <audio controls preload="metadata" className="max-w-full"><source src={objectUrl} type={mimeType} />Your browser can&apos;t play this audio.</audio>
      ) : (
        <a href={objectUrl} download={attachment.name} className="block max-w-56 truncate text-xs font-semibold text-blue-800">⬇ Download {attachment.name}</a>
      )}
      {objectUrl && (isImage || isVideo || isAudio) && <a href={objectUrl} download={attachment.name} className="mt-1 block text-[10px] text-blue-800">Download {attachment.name}</a>}
      {error && <p role="alert" className="mt-1 text-[10px] text-rose-700">{error}</p>}
    </div>
  );
}
