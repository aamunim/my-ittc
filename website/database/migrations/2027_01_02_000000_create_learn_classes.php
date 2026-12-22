<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A class of every week (weekday), or of one day (on_day).
        Schema::create('learn_classes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('subject_id')->constrained('learn_subjects')->cascadeOnDelete();
            $table->foreignId('batch_id')->nullable()->constrained('learn_batches')->cascadeOnDelete(); // none: all the subject's
            $table->foreignId('teacher_id')->nullable()->constrained('learn_teachers')->nullOnDelete();
            $table->unsignedTinyInteger('weekday')->nullable()->index(); // 0 is Sunday
            $table->date('on_day')->nullable()->index();
            $table->string('starts_at', 5); // 09:30
            $table->string('ends_at', 5);
            $table->string('room', 100)->nullable();
            $table->string('link', 500)->nullable();
            $table->timestamps();
        });
        Schema::create('learn_class_offs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->constrained('learn_classes')->cascadeOnDelete();
            $table->date('day')->index();
            $table->string('why', 200)->nullable();
            $table->timestamps();
            $table->unique(['class_id', 'day']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('learn_class_offs');
        Schema::dropIfExists('learn_classes');
    }
};
