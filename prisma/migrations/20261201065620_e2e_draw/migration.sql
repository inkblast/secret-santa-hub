-- AlterTable
ALTER TABLE "Assignment" ADD COLUMN     "ciphertext" TEXT,
ALTER COLUMN "receiverParticipantId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Participant" ADD COLUMN     "encryptedKey" TEXT,
ADD COLUMN     "publicKey" JSONB;

-- Exactly one of: plaintext receiver (server draw) or ciphertext (encrypted draw).
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_receiver_xor_ciphertext" CHECK (("receiverParticipantId" IS NOT NULL) <> ("ciphertext" IS NOT NULL));
