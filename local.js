import server, { app } from "./api/ludo.js";
import express from "express";

app.use(express.static("dist"));
server.listen(
  Number(process.env.PORT || 3000),
  process.env.HOST || "127.0.0.1",
  (error) => {
    if (error) throw error;
    console.log("Listening on port", server.address().port);
  },
);
