import { Schema, models, model } from "mongoose";

const ShiftSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
    locationId: { type: Schema.Types.ObjectId, ref: "Location", required: true },
    assignedTo: { type: Schema.Types.ObjectId, ref: "User", default: null },
    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    status: {
      type: String,
      enum: ["scheduled", "open", "claimed", "completed", "cancelled"],
      default: "scheduled",
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

// The shift list and the roster both read a company's shifts in time order.
ShiftSchema.index({ companyId: 1, startTime: 1 });

export default models.Shift || model("Shift", ShiftSchema);