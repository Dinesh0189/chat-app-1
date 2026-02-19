const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(express.static("public"));

let users = {};

io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  socket.on("join", (username) => {
    users[socket.id] = { username, id: socket.id };
    socket.username = username;
    
    // Broadcast entering user
    socket.broadcast.emit("system", `${username} joined the chat`);
    
    // Send updated user list to everyone
    io.emit("updateUserList", Object.values(users));
  });

  socket.on("chatMessage", (msg) => {
    // Basic XSS protection could go here
    io.emit("message", {
      user: socket.username,
      id: socket.id,
      text: msg,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
  });

  // --- Calling Signaling ---
  socket.on("callUser", (data) => {
    io.to(data.userToCall).emit("callUser", { 
      signal: data.signalData, 
      from: data.from, 
      name: data.name 
    });
  });

  socket.on("answerCall", (data) => {
    io.to(data.to).emit("callAccepted", data.signal);
  });

  socket.on("ice-candidate", (data) => {
    io.to(data.to).emit("ice-candidate", {
      candidate: data.candidate
    });
  });
  
  socket.on("endCall", (data) => {
    io.to(data.to).emit("callEnded");
  });

  socket.on("disconnect", () => {
    if (socket.username) {
      socket.broadcast.emit("system", `${socket.username} left the chat`);
      delete users[socket.id];
      io.emit("updateUserList", Object.values(users));
    }
    console.log("User disconnected:", socket.id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
