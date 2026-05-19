export interface DocumentFile {
  filename: string
  content: string
}

export interface DocumentLoaderPort {
  loadAll(): Promise<DocumentFile[]>
}
