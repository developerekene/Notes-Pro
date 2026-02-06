import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Modal,
  TextInput,
  Alert,
  Platform,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Notifications from "expo-notifications";
import { Audio } from "expo-av";
import axios from "axios";

/* ---------- Types ---------- */
interface Note {
  title: string;
  content: string;
}

type RecordField = "title" | "content";

/* ---------- Component ---------- */
const NotesScreen: React.FC = () => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [modalVisible, setModalVisible] = useState<boolean>(false);
  const [title, setTitle] = useState<string>("");
  const [content, setContent] = useState<string>("");
  const [isRecordingTitle, setIsRecordingTitle] = useState<boolean>(false);
  const [isRecordingContent, setIsRecordingContent] = useState<boolean>(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  const recordingRef = useRef<Audio.Recording | null>(null);

  useEffect(() => {
    loadNotes();

    if (Platform.OS !== "web") {
      Notifications.requestPermissionsAsync();
    }
  }, []);

  /* ---------- Storage ---------- */
  const loadNotes = async (): Promise<void> => {
    try {
      const storedNotes = await AsyncStorage.getItem("notes");
      if (storedNotes) {
        setNotes(JSON.parse(storedNotes));
      }
    } catch (error) {
      console.log("Error loading notes:", error);
    }
  };

  const saveNote = async (): Promise<void> => {
    if (!title.trim() || !content.trim()) {
      Alert.alert("Error", "Please enter both title and content");
      return;
    }

    let updatedNotes: Note[];

    if (editingIndex !== null) {
      updatedNotes = [...notes];
      updatedNotes[editingIndex] = { title, content };
    } else {
      const newNote: Note = { title, content };
      updatedNotes = [newNote, ...notes];

      await Notifications.scheduleNotificationAsync({
        content: {
          title: "New Note Added",
          body: `Note "${title}" has been created!`,
        },
        trigger: null,
      });
    }

    setNotes(updatedNotes);
    await AsyncStorage.setItem("notes", JSON.stringify(updatedNotes));

    setTitle("");
    setContent("");
    setEditingIndex(null);
    setModalVisible(false);
    setIsRecordingTitle(false);
    setIsRecordingContent(false);
  };

  const recordingOptions: Audio.RecordingOptions = {
    android: {
      extension: ".m4a",
      outputFormat: Audio.AndroidOutputFormat.MPEG_4,
      audioEncoder: Audio.AndroidAudioEncoder.AAC,
      sampleRate: 44100,
      numberOfChannels: 2,
      bitRate: 128000,
    },
    ios: {
      extension: ".m4a",
      audioQuality: Audio.IOSAudioQuality.HIGH,
      sampleRate: 44100,
      numberOfChannels: 2,
      bitRate: 128000,
      linearPCMBitDepth: 16,
      linearPCMIsBigEndian: false,
      linearPCMIsFloat: false,
    },
    web: {
      mimeType: undefined,
      bitsPerSecond: undefined
    }
  };

  /* ---------- Voice to Text ---------- */
  const startRecording = async (field: RecordField): Promise<void> => {
    try {
      const permission = await Audio.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission required", "Please allow microphone access.");
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const recording = new Audio.Recording();
      await recording.prepareToRecordAsync(recordingOptions);
      await recording.startAsync();

      recordingRef.current = recording;

      field === "title"
        ? setIsRecordingTitle(true)
        : setIsRecordingContent(true);
    } catch (err) {
      console.log("Recording start error:", err);
    }
  };

  const stopRecording = async (field: RecordField): Promise<void> => {
    try {
      const recording = recordingRef.current;
      if (!recording) return;

      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      recordingRef.current = null;

      if (!uri) return;

      const formData = new FormData();
      formData.append("file", {
        uri,
        type: "audio/wav",
        name: "recording.wav",
      } as any);

      const response = await axios.post(
        "YOUR_TRANSCRIPTION_API_URL",
        formData,
        { headers: { "Content-Type": "multipart/form-data" } }
      );

      const text: string = response.data?.transcript ?? "";

      field === "title" ? setTitle(text) : setContent(text);

      setIsRecordingTitle(false);
      setIsRecordingContent(false);
    } catch (err) {
      console.log("Recording stop error:", err);
      setIsRecordingTitle(false);
      setIsRecordingContent(false);
    }
  };

  /* ---------- CRUD ---------- */
  const deleteNote = (index: number): void => {
    Alert.alert("Delete Note", "Are you sure you want to delete this note?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const updatedNotes = [...notes];
          updatedNotes.splice(index, 1);
          setNotes(updatedNotes);
          await AsyncStorage.setItem("notes", JSON.stringify(updatedNotes));
        },
      },
    ]);
  };

  const editNote = (index: number): void => {
    const note = notes[index];
    setTitle(note.title);
    setContent(note.content);
    setEditingIndex(index);
    setModalVisible(true);
  };

  const renderNoteCard = ({
    item,
    index,
  }: {
    item: Note;
    index: number;
  }) => (
    <View style={styles.noteCard}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={styles.noteTitle}>{item.title}</Text>
        <View style={{ flexDirection: "row", gap: 15 }}>
          <TouchableOpacity onPress={() => editNote(index)}>
            <Ionicons name="create-outline" size={20} color="#1e90ff" />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => deleteNote(index)}>
            <Ionicons name="trash-outline" size={20} color="#ff6347" />
          </TouchableOpacity>
        </View>
      </View>
      <Text style={styles.noteContent}>{item.content}</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.appName}>Note Pro</Text>
      </View>

      {notes.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>You don’t have any notes</Text>
        </View>
      ) : (
        <FlatList
          data={notes}
          renderItem={renderNoteCard}
          keyExtractor={(_, index) => index.toString()}
        />
      )}

      <TouchableOpacity
        style={styles.floatingButton}
        onPress={() => setModalVisible(true)}
      >
        <Ionicons name="add" size={32} color="white" />
      </TouchableOpacity>

      {/* Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.inputContainer}>
              <TextInput
                placeholder="Title"
                style={styles.input}
                value={title}
                onChangeText={setTitle}
              />
              <TouchableOpacity
                onPress={
                  isRecordingTitle
                    ? () => stopRecording("title")
                    : () => startRecording("title")
                }
              >
                <Ionicons
                  name="mic-outline"
                  size={24}
                  color={isRecordingTitle ? "#ff6347" : "#1e90ff"}
                />
              </TouchableOpacity>
            </View>

            <View style={styles.inputContainer}>
              <TextInput
                placeholder="Content"
                style={[styles.input, { height: 100 }]}
                value={content}
                onChangeText={setContent}
                multiline
              />
              <TouchableOpacity
                onPress={
                  isRecordingContent
                    ? () => stopRecording("content")
                    : () => startRecording("content")
                }
              >
                <Ionicons
                  name="mic-outline"
                  size={24}
                  color={isRecordingContent ? "#ff6347" : "#1e90ff"}
                />
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.saveButton} onPress={saveNote}>
              <Text style={styles.modalButtonText}>
                {editingIndex !== null ? "Update Note" : "Save Note"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

/* ---------- Styles ---------- */
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f7f7f7" },
  header: { padding: 15, backgroundColor: "#fff" },
  appName: { fontSize: 20, fontWeight: "bold" },
  emptyContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
  emptyText: { fontSize: 18, color: "#888" },
  noteCard: {
    backgroundColor: "#fff",
    margin: 10,
    padding: 15,
    borderRadius: 10,
  },
  noteTitle: { fontSize: 16, fontWeight: "bold" },
  noteContent: { fontSize: 14, color: "#555" },
  floatingButton: {
    position: "absolute",
    bottom: 30,
    right: 30,
    backgroundColor: "#1e90ff",
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: "center",
    alignItems: "center",
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.3)",
  },
  modalContent: {
    backgroundColor: "#fff",
    padding: 20,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 10,
  },
  input: {
    flex: 1,
    backgroundColor: "#f0f0f0",
    borderRadius: 8,
    padding: 10,
  },
  saveButton: {
    backgroundColor: "#1e90ff",
    padding: 15,
    borderRadius: 10,
    alignItems: "center",
  },
  modalButtonText: { color: "#fff", fontSize: 16 },
});

export default NotesScreen;