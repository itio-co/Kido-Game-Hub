import { mount } from 'svelte';
import Editor from './Editor.svelte';
import '../theme/flowEditor.css';

const target = document.getElementById('editor');
if (!target) throw new Error('missing #editor');
mount(Editor, { target });
