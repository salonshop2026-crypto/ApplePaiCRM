import React, { useState, useRef } from 'react';
import { Upload, FileText, CheckCircle2, AlertCircle, X, Lock, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { DocumentMetadata, maskAadhaar, maskPan } from '@/services/shopService';
import { uploadImageToCloudinary } from '@/services/cloudinaryUploadService';
import { ImageUploadHint } from '@/components/ImageUploadHint';

interface DocumentUploadFieldProps {
  label: string;
  docType: 'aadhaar' | 'pan' | 'general';
  value?: DocumentMetadata;
  onChange: (doc?: DocumentMetadata) => void;
  disabled?: boolean;
}

const MAX_SIZE_MB = 4;
const MAX_SIZE_BYTES = MAX_SIZE_MB * 1024 * 1024;
const ACCEPTED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

export const DocumentUploadField: React.FC<DocumentUploadFieldProps> = ({
  label,
  docType,
  value,
  onChange,
  disabled = false,
}) => {
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [docNumber, setDocNumber] = useState<string>(value?.maskedNumber || '');
  const [showFullNumber, setShowFullNumber] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const formatDocNumber = (val: string) => {
    if (docType === 'aadhaar') {
      const digits = val.replace(/\D/g, '').slice(0, 12);
      if (digits.length <= 4) return digits;
      if (digits.length <= 8) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
      return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8, 12)}`;
    }
    if (docType === 'pan') {
      return val.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 10);
    }
    return val;
  };

  const handleDocNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatDocNumber(e.target.value);
    setDocNumber(formatted);
    if (value) {
      const masked = docType === 'aadhaar' ? maskAadhaar(formatted) : (docType === 'pan' ? maskPan(formatted) : formatted);
      onChange({
        ...value,
        maskedNumber: masked,
      });
    }
  };

  const handleFileProcess = async (file: File) => {
    setError(null);

    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError('Invalid file type. Allowed: PDF, JPG, PNG, WEBP.');
      return;
    }

    if (file.size > MAX_SIZE_BYTES) {
      setError(`File is too large (${(file.size / (1024 * 1024)).toFixed(1)}MB). Maximum allowed is ${MAX_SIZE_MB}MB.`);
      return;
    }

    try {
      const result = await uploadImageToCloudinary(file, 'saloniq/private-documents', docType, 'private-document');
      const masked = docType === 'aadhaar' ? maskAadhaar(docNumber) : (docType === 'pan' ? maskPan(docNumber) : docNumber);
      onChange({
        name: file.name,
        url: result,
        fileSize: file.size,
        fileType: file.type,
        uploadedAt: new Date().toISOString(),
        maskedNumber: masked || undefined,
        verified: false,
        isPrivate: true,
      });
    } catch (uploadError) { setError(uploadError instanceof Error ? uploadError.message : 'Document upload failed.'); }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (disabled) return;
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileProcess(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFileProcess(e.target.files[0]);
    }
  };

  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (fileInputRef.current) fileInputRef.current.value = '';
    onChange(undefined);
    setError(null);
  };

  const isImage = value?.fileType?.startsWith('image/') || value?.name?.match(/\.(jpg|jpeg|png|webp)$/i);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
          {label}
          <span className="text-muted-foreground font-normal">(Optional)</span>
        </Label>
        <Badge variant="outline" className="text-[10px] px-2 py-0.5 border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
          <Lock className="w-2.5 h-2.5" />
          Private Cloudinary Storage
        </Badge>
      </div>

      {/* Document Identification Number (Masked) */}
      <div className="space-y-1">
        <div className="relative">
          <Input
            type={showFullNumber ? 'text' : 'password'}
            placeholder={docType === 'aadhaar' ? 'Aadhaar Number (e.g. 1234-5678-9012)' : (docType === 'pan' ? 'PAN Card Number (e.g. ABCDE1234F)' : 'Document ID Number')}
            value={docNumber}
            onChange={handleDocNumberChange}
            disabled={disabled}
            className="h-8 text-xs bg-background border-input pr-8 text-foreground placeholder:text-muted-foreground"
          />
          {docNumber && (
            <button
              type="button"
              onClick={() => setShowFullNumber(!showFullNumber)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              title={showFullNumber ? 'Hide Number' : 'Show Number'}
            >
              {showFullNumber ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
        <p className="text-[10px] text-muted-foreground">
          {docType === 'aadhaar' ? 'Will be saved with privacy masking (e.g. XXXX-XXXX-1234)' : (docType === 'pan' ? '10-character alphanumeric PAN' : 'Confidential ID number')}
        </p>
      </div>

      {/* File Dropzone or Attached Card */}
      {value ? (
        <div className="relative rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-amber-950/20 p-3 flex items-center justify-between group">
          <div className="flex items-center space-x-3 overflow-hidden">
            {isImage && value.url && !value.isPrivate ? (
              <div className="h-12 w-12 rounded-lg overflow-hidden border border-amber-300 dark:border-amber-700 shrink-0 bg-background">
                <img src={value.url} alt="Document Preview" className="h-full w-full object-cover" />
              </div>
            ) : (
              <div className="h-12 w-12 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 flex items-center justify-center shrink-0">
                <FileText className="h-6 w-6 text-rose-600 dark:text-rose-400" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-semibold text-foreground truncate">{value.name}</p>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              </div>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                {value.fileSize ? `${(value.fileSize / 1024).toFixed(1)} KB` : 'Attached'} • Private document
              </p>
              {value.maskedNumber && (
                <p className="text-[10px] font-mono text-primary font-bold mt-0.5">
                  ID: {value.maskedNumber}
                </p>
              )}
            </div>
          </div>
          {!disabled && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleRemove}
              className="h-7 w-7 text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-full"
              title="Remove document"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ) : (
        <div
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
          onClick={() => !disabled && fileInputRef.current?.click()}
          className={`relative border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-all duration-200 ${
            dragActive
              ? 'border-amber-500 bg-amber-500/10'
              : 'border-slate-300 dark:border-slate-700 hover:border-amber-500 hover:bg-muted/40'
          } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp"
            onChange={handleChange}
            className="hidden"
            disabled={disabled}
          />
          <div className="flex flex-col items-center justify-center space-y-1.5">
            <div className="h-8 w-8 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <Upload className="h-4 w-4" />
            </div>
            <div className="text-xs text-foreground font-medium">
              <span className="font-semibold text-primary">Click to upload</span> or drag and drop
            </div>
            <p className="text-[10px] text-muted-foreground">
              PDF, JPG, PNG or WEBP (Max {MAX_SIZE_MB}MB)
            </p>
            <ImageUploadHint kind="document" />
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center space-x-1.5 text-xs text-rose-600 dark:text-rose-400 pt-0.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};
