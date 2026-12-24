.DEFAULT_GOAL := build
.PHONY: setup dev run build test check clean site site-preview tui iso qemu

node_modules: package.json package-lock.json
	npm ci
	touch node_modules

setup: node_modules ## Frontend-Abhängigkeiten installieren

dev: node_modules ## GUI mit Hot-Reload starten
	npm run tauri dev

build: node_modules ## Release-Programm: src-tauri/target/release/diskreap
	npm run tauri build -- --no-bundle

run: build ## Release-Programm bauen und starten
	./src-tauri/target/release/diskreap

test: node_modules ## Alle Tests
	npm test
	mkdir -p dist && cd src-tauri && cargo test
	cd tui && cargo test

check: node_modules ## Typen, Formatierung und Lints prüfen
	npx tsc --noEmit
	mkdir -p dist && cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings
	cd tui && cargo fmt --check && cargo clippy --all-targets -- -D warnings

clean: ## Build-Artefakte entfernen
	rm -rf dist
	cd src-tauri && cargo clean
	cd tui && cargo clean

site: node_modules ## Projektseite aus site/ nach docs/ bauen
	npm run site

site-preview: site ## Projektseite lokal ansehen (http://localhost:8080)
	npm run site:preview

tui: ## Früheres Terminal-Grundgerüst starten
	cd tui && cargo run

iso: ## Live-ISO nach iso/out/ bauen (als root)
	./scripts/build-iso.sh

qemu: ## ISO in QEMU booten, nur mit virtuellem Laufwerk (als root)
	./scripts/qemu-run.sh
