import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';

import { generateKotlin, loadSchemas } from '../codegen';
import { addAppGradleConfig, addKspClasspath } from '../index';

const SCHEMA_MODULE = path.resolve(__dirname, '../../../build/schema.js');

function writeFixture(body: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eaf-'));
  fs.writeFileSync(
    path.join(dir, 'appfunctions.schema.ts'),
    `import { defineAppFunction, t } from ${JSON.stringify(SCHEMA_MODULE)};\n${body}`
  );
  return dir;
}

const NOTES = `
export const createNote = defineAppFunction({
  id: 'createNote',
  description: 'Creates a note with a title and an optional body.',
  params: { title: t.string('Title of the note'), body: t.string('Body text').optional(), tags: t.stringList('Tags').optional() },
  returns: { id: t.string('ID of the new note'), pinned: t.boolean('Whether the note is pinned') },
  returnsDescription: 'The created note.',
});
export const countNotes = defineAppFunction({
  id: 'countNotes',
  description: 'Counts all notes.',
  returns: { count: t.int('Number of notes') },
});
export const clearCache = defineAppFunction({ id: 'clearCache', description: 'Clears the cache.' });
export default [createNote, countNotes, clearCache];
`;

test('loads a TypeScript schema file', () => {
  const schemas = loadSchemas(writeFixture(NOTES));
  assert.deepEqual(schemas.map((s) => s.id), ['createNote', 'countNotes', 'clearCache']);
  assert.equal(schemas[0].params.body.isOptional, true);
});

test('generates Kotlin with params, results and KDoc', () => {
  const kt = generateKotlin(loadSchemas(writeFixture(NOTES)), 'com.example.notes.appfunctions');
  assert.match(kt, /package com\.example\.notes\.appfunctions/);
  assert.doesNotMatch(kt, /CreateNoteParams/);
  assert.match(kt, /@param title Title of the note/);
  assert.match(kt, /suspend fun createNote\(\n    title: String,\n    body: String\? = null,\n    tags: List<String>\? = null,\n  \): CreateNoteResult \{/);
  assert.match(kt, /put\("title", title\)/);
  assert.match(kt, /tags\?\.let \{ put\("tags", JSONArray\(it\)\) \}/);
  assert.match(kt, /\/\*\* ID of the new note \*\/\n  val id: String,/);
  assert.match(kt, /pinned = resultJson\.getBoolean\("pinned"\),/);
  assert.match(kt, /@return The created note\./);
  assert.match(kt, /suspend fun countNotes\(\): CountNotesResult \{/);
  assert.match(kt, /suspend fun clearCache\(\): Unit \{/);
  assert.match(kt, /appFunctionXmlFileName = "expo_app_functions"/);
});

test('rejects duplicate ids', () => {
  const dir = writeFixture(`
const a = defineAppFunction({ id: 'dup', description: 'A' });
export default [a, a];`);
  assert.throws(() => loadSchemas(dir), /Duplicate function id "dup"/);
});

test('rejects bad identifiers and missing descriptions', () => {
  assert.throws(() => loadSchemas(writeFixture(`export default [defineAppFunction({ id: 'Bad-Id', description: 'x' })];`)), /camelCase/);
  assert.throws(() => loadSchemas(writeFixture(`export default [defineAppFunction({ id: 'fun', description: 'x' })];`)), /Kotlin keyword/);
  assert.throws(() => loadSchemas(writeFixture(`export default [defineAppFunction({ id: 'ok', description: 'x', params: { a: t.string('') } })];`)), /needs a description/);
});

test('escapes comment terminators in descriptions', () => {
  const kt = generateKotlin(
    loadSchemas(writeFixture(`export default [defineAppFunction({ id: 'evil', description: 'ends */ here' })];`)),
    'com.x.appfunctions'
  );
  assert.doesNotMatch(kt, /ends \*\/ here/);
});

const ROOT_GRADLE = `buildscript {
  repositories { google() }
  dependencies {
    classpath('com.android.tools.build:gradle')
  }
}`;

const APP_GRADLE = `apply plugin: "com.android.application"
apply plugin: "org.jetbrains.kotlin.android"

android { }

dependencies {
    implementation("com.facebook.react:react-android")
}`;

test('adds KSP classpath once', () => {
  const once = addKspClasspath(ROOT_GRADLE, '2.3.13');
  assert.match(once, /symbol-processing-gradle-plugin:2\.3\.13/);
  assert.equal(addKspClasspath(once, '2.3.13'), once);
});

test('applies KSP and dependencies to the app module once', () => {
  const once = addAppGradleConfig(APP_GRADLE, '1.0.0-rc01');
  assert.match(once, /apply plugin: "com\.android\.application"\napply plugin: "com\.google\.devtools\.ksp"/);
  assert.match(once, /ksp\("androidx\.appfunctions:appfunctions-compiler:1\.0\.0-rc01"\)/);
  assert.equal(addAppGradleConfig(once, '1.0.0-rc01'), once);
});
