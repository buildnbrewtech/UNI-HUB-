import mongoose from 'mongoose';
import {
  ALL_PLOT_AREA_UNITS,
  ALL_PLOT_STATUSES,
  FACING_DIRECTIONS,
  PLOT_AREA_UNITS,
  PLOT_HOLD_REQUEST_STATUS,
  PLOT_STATUS,
} from '@uniihub/shared';

const plotSchema = new mongoose.Schema(
  {
    layout: { type: mongoose.Schema.Types.ObjectId, ref: 'PlotLayout', required: true, index: true },
    plotNumber: { type: String, required: true, trim: true, maxlength: 30 },
    sizeSqFt: { type: Number, required: true, min: 1 },
    areaValue: { type: Number, min: 0.01, default: null },
    areaUnit: { type: String, enum: ALL_PLOT_AREA_UNITS, default: PLOT_AREA_UNITS.SQ_FT },
    dimensions: { type: String, trim: true, maxlength: 60, default: '' },
    facing: { type: String, enum: FACING_DIRECTIONS, required: true },
    price: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ALL_PLOT_STATUSES,
      default: PLOT_STATUS.AVAILABLE,
      index: true,
    },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    boundary: {
      type: {
        type: String,
        enum: ['Polygon'],
        required: true,
        default: 'Polygon',
      },
      coordinates: {
        type: [[[Number]]],
        required: true,
      },
    },
    hold: {
      status: {
        type: String,
        enum: Object.values(PLOT_HOLD_REQUEST_STATUS),
        default: PLOT_HOLD_REQUEST_STATUS.NONE,
      },
      requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      requestedAt: { type: Date, default: null },
      requestNote: { type: String, trim: true, maxlength: 300, default: '' },
      heldBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      startsAt: { type: Date, default: null },
      expiresAt: { type: Date, default: null, index: true },
      releasedAt: { type: Date, default: null },
    },
  },
  { timestamps: true },
);

plotSchema.index({ layout: 1, plotNumber: 1 }, { unique: true });
plotSchema.index({ boundary: '2dsphere' });

plotSchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const Plot = mongoose.model('Plot', plotSchema);
