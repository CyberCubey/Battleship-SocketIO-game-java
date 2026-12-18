const chatForm = document.getElementById("chatForm");
const chatBox = document.getElementById("chatBox");

if (window.io) {
  const chatSocket = io();
  window.gameSocket = chatSocket;

  if (chatForm && chatBox) {
    chatSocket.on("chat", (messageText) => {

      const message = document.createElement("p");
      message.className = "chat-message";
      message.textContent = String(messageText);

      chatBox.appendChild(message);
      chatBox.scrollTop = chatBox.scrollHeight;
    });

    chatForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const input = chatForm.elements.message;
      const value = input.value.trim();

      if (value) {
        chatSocket.emit("chat", value);
        input.value = "";
      }
    });
  }
}