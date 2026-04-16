#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const appJsonPath = path.join(__dirname, '.homeycompose', 'app.json');
const pkgJsonPath = path.join(__dirname, 'package.json');

const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
const parts = appJson.version.split('.');
parts[2] = String(parseInt(parts[2], 10) + 1);
appJson.version = parts.join('.');
fs.writeFileSync(appJsonPath, JSON.stringify(appJson, null, 2) + '\n');

const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
pkgJson.version = appJson.version;
fs.writeFileSync(pkgJsonPath, JSON.stringify(pkgJson, null, 2) + '\n');

console.log(`Version bumped to ${appJson.version}`);
