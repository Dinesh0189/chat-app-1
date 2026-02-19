const socket = io();

// DOM Elements
const joinScreen = document.getElementById("joinScreen");
const chatScreen = document.getElementById("chatScreen");
const usernameInput = document.getElementById("username");
const messageInput = document.getElementById("messageInput");
const messagesDiv = document.getElementById("messages");
const usersList = document.getElementById("usersList");
const userCount = document.getElementById("userCount");
const callModal = document.getElementById("callModal");
const localVideo = document.getElementById("localVideo");
const remoteVideo = document.getElementById("remoteVideo");
const callStatus = document.getElementById("callStatus");
const acceptCallBtn = document.getElementById("acceptCallBtn");

let myUsername = "";
let stream = null;
let callerSignal = null;
let callAccepted = false;
let receiverId = "";
let callerId = "";
let connectionRef = null;

// Audio for notifications
const notificationSound = new Audio("https://assets.mixkit.co/active_storage/sfx/2354/2354-preview.m4a");

// --- JOIN ---
function joinChat() {
  const username = usernameInput.value.trim();
  if (!username) return alert("Please enter a username");

  myUsername = username;
  socket.emit("join", username);

  document.getElementById("myName").textContent = username;

  // Set avatar initial
  const avatarEl = document.getElementById("myAvatar");
  avatarEl.textContent = username.charAt(0).toUpperCase();
  // Simple styling injection for the avatar text centered
  avatarEl.style.display = "flex";
  avatarEl.style.alignItems = "center";
  avatarEl.style.justifyContent = "center";
  avatarEl.style.fontSize = "24px";
  avatarEl.style.color = "white";

  joinScreen.classList.add("hidden");
  chatScreen.classList.remove("hidden");

  // Get User Media for calls immediately to be ready
  navigator.mediaDevices.getUserMedia({ video: true, audio: true })
    .then((currentStream) => {
      stream = currentStream;
      localVideo.srcObject = stream;
    })
    .catch((err) => {
      console.error("Error accessing media devices:", err);
      // Optional: Disable call buttons if no media
    });
}

// --- CHAT ---
function sendMessage() {
  const msg = messageInput.value.trim();
  if (!msg) return;

  socket.emit("chatMessage", msg);
  messageInput.value = "";
}

// Enter key to send
messageInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") sendMessage();
});

socket.on("message", (data) => {
  appendMessage(data);
  if (data.id !== socket.id) notificationSound.play().catch(e => console.log('Audio play failed', e));
});

socket.on("system", (msg) => {
  const div = document.createElement("div");
  div.className = "system-msg";
  div.textContent = msg;
  messagesDiv.appendChild(div);
  scrollToBottom();
});

// Update Users Sidebar
socket.on("updateUserList", (users) => {
  usersList.innerHTML = "";
  userCount.textContent = `${users.length} active`;

  users.forEach(user => {
    if (user.id === socket.id) return;

    const li = document.createElement("li");
    li.className = "user-item";
    li.innerHTML = `
      <div class="user-avatar-small">${user.username.charAt(0).toUpperCase()}</div>
      <div class="user-info">
        <div class="user-name">${user.username}</div>
      </div>
      <div class="call-icon" onclick="callUser('${user.id}', '${user.username}')">🎥</div>
    `;
    usersList.appendChild(li);
  });
});

function appendMessage(data) {
  const isMe = data.id === socket.id;

  const div = document.createElement("div");
  div.className = `message-card ${isMe ? "sent" : "received"}`;

  div.innerHTML = `
    <span class="msg-meta">${isMe ? "You" : data.user} • ${data.time}</span>
    ${data.text}
  `;

  messagesDiv.appendChild(div);
  scrollToBottom();
}

function scrollToBottom() {
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

// --- THEME ---
function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme");
  const newTheme = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", newTheme);
}

// --- WEBRTC VIDEO CALLING --- //

// 1. Initiate Call
window.callUser = (id, name) => {
  receiverId = id;
  callStatus.textContent = `Calling ${name}...`;
  callModal.classList.remove("hidden");
  acceptCallBtn.classList.add("hidden");

  // Create peer initiator
  const peer = new SimplePeer({
    initiator: true,
    trickle: false,
    stream: stream,
    config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }
  });

  peer.on("signal", (data) => {
    socket.emit("callUser", {
      userToCall: id,
      signalData: data,
      from: socket.id,
      name: myUsername
    });
  });

  peer.on("stream", (remoteStream) => {
    remoteVideo.srcObject = remoteStream;
  });

  socket.on("callAccepted", (signal) => {
    callAccepted = true;
    callStatus.textContent = `In call with ${name}`;
    peer.signal(signal);
  });

  connectionRef = peer;

  // Handle end call from this side
  document.getElementById("endCallBtn").onclick = () => {
    leaveCall();
    socket.emit("endCall", { to: id });
  };
};

// 2. Receive Call
socket.on("callUser", (data) => {
  callAccepted = false;
  callerId = data.from;
  callerSignal = data.signal;

  callModal.classList.remove("hidden");
  callStatus.textContent = `${data.name} is calling...`;
  acceptCallBtn.classList.remove("hidden");

  // Re-bind end call button to just close/reject
  document.getElementById("endCallBtn").onclick = () => {
    leaveCall();
    socket.emit("endCall", { to: callerId });
  };
});

// 3. Accept Call
window.acceptCall = () => {
  callAccepted = true;
  acceptCallBtn.classList.add("hidden");
  callStatus.textContent = "Connecting...";

  const peer = new SimplePeer({
    initiator: false,
    trickle: false,
    stream: stream,
    config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }
  });

  peer.on("signal", (data) => {
    socket.emit("answerCall", { signal: data, to: callerId });
  });

  peer.on("stream", (remoteStream) => {
    remoteVideo.srcObject = remoteStream;
    callStatus.textContent = "Connected";
  });

  peer.signal(callerSignal);
  connectionRef = peer;

  document.getElementById("endCallBtn").onclick = () => {
    leaveCall();
    socket.emit("endCall", { to: callerId });
  };
};

socket.on("callEnded", () => {
  leaveCall();
});

function leaveCall() {
  callAccepted = false;
  if (connectionRef) connectionRef.destroy();
  callModal.classList.add("hidden");
  callStatus.textContent = "";
  // We do not stop our own stream so we are ready for next call
}
