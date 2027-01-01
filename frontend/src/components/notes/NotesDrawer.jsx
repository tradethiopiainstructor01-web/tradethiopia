import React, { useState, useEffect } from 'react';
import {
  Drawer,
  DrawerBody,
  DrawerHeader,
  DrawerOverlay,
  DrawerContent,
  DrawerCloseButton,
  FormControl,
  FormLabel,
  Input,
  Button,
  Box,
  Flex,
  useToast,
  Divider,
  Heading,
  Text,
  VStack,
  useColorModeValue,
} from '@chakra-ui/react';
import axios from '../../services/axiosInstance';
import { sendOrQueue, QUEUED_TOAST } from '../../offline/send';
import ReactQuill from 'react-quill';
import 'react-quill/dist/quill.snow.css';
import NotesContainer from './NotesContainer';

const NotesDrawer = ({ isOpen, onClose, onNotesUpdate }) => {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [notes, setNotes] = useState([]);
  const [selectedNoteId, setSelectedNoteId] = useState(null);
  const toast = useToast();

  useEffect(() => {
    if (isOpen) {
      axios.get('/notes')
        .then((response) => {
          setNotes(response.data);
          onNotesUpdate?.(response.data);
        })
        .catch((error) => {
          console.error('Error fetching notes:', error);
        });
    }
  }, [isOpen, onNotesUpdate]);

  const handleSave = () => {
    const noteData = { title, content };

    if (selectedNoteId) {
      const editing = notes.find((note) => note._id === selectedNoteId);
      sendOrQueue({
        method: 'put',
        url: `/notes/${selectedNoteId}`,
        body: noteData,
        base: editing?.updatedAt,
        title: title || 'Note',
        optimistic: () => ({ ...editing, ...noteData, pendingSync: true }),
      })
        .then(({ data: saved, queued }) => {
          if (queued) toast(QUEUED_TOAST);
          const updatedNotes = notes.map((note) =>
            note._id === selectedNoteId ? saved : note
          );
          setNotes(updatedNotes);
          onNotesUpdate?.(updatedNotes);
          if (!queued) toast({
            title: 'Note updated.',
            description: 'Your note was updated successfully.',
            status: 'success',
            duration: 5000,
            isClosable: true,
          });
        })
        .catch((error) => {
          console.error('Error updating note:', error);
          toast({ title: 'Note not saved', description: error.response?.data?.message || error.message, status: 'error', duration: 4000, isClosable: true });
        });
    } else {
      sendOrQueue({
        method: 'post',
        url: '/notes',
        body: noteData,
        title: title || 'Note',
        optimistic: () => ({ ...noteData, _id: `pending-${Date.now()}`, pendingSync: true }),
      })
        .then(({ data: saved, queued }) => {
          if (queued) toast(QUEUED_TOAST);
          const nextNotes = [...notes, saved];
          setNotes(nextNotes);
          onNotesUpdate?.(nextNotes);
          if (!queued) toast({
            title: 'Note saved.',
            description: 'Your note was saved successfully.',
            status: 'success',
            duration: 2000,
            isClosable: true,
          });
        })
        .catch((error) => {
          console.error('Error saving note:', error);
          toast({ title: 'Note not saved', description: error.response?.data?.message || error.message, status: 'error', duration: 4000, isClosable: true });
        });
    }

    setTitle('');
    setContent('');
    setSelectedNoteId(null);
  };

  const handleEdit = (noteId) => {
    const note = notes.find((n) => n._id === noteId);
    setTitle(note?.title || '');
    setContent(note?.content || '');
    setSelectedNoteId(noteId);
  };

  const handleDelete = (noteId) => {
    axios.delete(`/notes/${noteId}`)
      .then(() => {
        setNotes((prevNotes) => {
          const updatedNotes = prevNotes.filter((note) => note._id !== noteId);
          onNotesUpdate?.(updatedNotes);
          return updatedNotes;
        });
      })
      .catch((error) => {
        console.error('Error deleting note:', error);
      });
  };

  const bodyBg = useColorModeValue('white', 'gray.800');
  const inputBg = useColorModeValue('white', 'gray.700');
  const textColor = useColorModeValue('gray.700', 'gray.100');

  return (
    <Drawer isOpen={isOpen} onClose={onClose} size="lg">
      <DrawerOverlay />
      <DrawerContent>
        <DrawerCloseButton />
        <DrawerHeader>
          <Heading size="md">Manage Your Notes</Heading>
        </DrawerHeader>

        <Divider />

        <DrawerBody bg={bodyBg} color={textColor}>
          <VStack spacing={4} align="stretch">
            <FormControl id="title" isRequired>
              <FormLabel>Title</FormLabel>
              <Input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Enter note title"
                size="lg"
                borderColor="gray.300"
                bg={inputBg}
              />
            </FormControl>

              <FormControl id="content" isRequired>
                <FormLabel>Content</FormLabel>
              <ReactQuill
                value={content}
                onChange={setContent}
                placeholder="Enter contents here ...."
                theme="snow"
                modules={{
                  toolbar: [
                    [{ header: '1' }, { header: '2' }, { font: [] }],
                    [{ list: 'ordered' }, { list: 'bullet' }],
                    [{ align: [] }],
                    ['bold', 'italic', 'underline'],
                    ['link'],
                    [{ color: [] }, { background: [] }],
                    ['emoji'],
                    ['clean'],
                  ],
                }}
                style={{ minHeight: '200px', maxHeight: '300px' }}
              />
            </FormControl>

            <Flex justify="space-between">
              <Button colorScheme="teal" onClick={handleSave} size="md">
                Save Note
              </Button>
              <Button variant="outline" colorScheme="red" onClick={onClose} size="md">
                Cancel
              </Button>
            </Flex>

            <Divider />

            <Box>
              <Text fontSize="lg" fontWeight="bold">Your Notes:</Text>
              <NotesContainer notes={notes} handleEdit={handleEdit} handleDelete={handleDelete} />
            </Box>
          </VStack>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
};

export default NotesDrawer;
