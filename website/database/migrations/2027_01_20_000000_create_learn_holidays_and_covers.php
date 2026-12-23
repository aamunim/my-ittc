<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Days on which no weekly class is held. An extra class of one day still is.
        Schema::create('learn_holidays', function (Blueprint $table) {
            $table->id();
            $table->date('from_day')->index();
            $table->date('to_day')->index();
            $table->string('name', 150)->nullable();
            $table->string('name_en', 150)->nullable();
            $table->boolean('is_told')->default(false);
            $table->timestamps();
        });
        // Another teacher takes a class on one day.
        Schema::create('learn_class_covers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->constrained('learn_classes')->cascadeOnDelete();
            $table->foreignId('teacher_id')->constrained('learn_teachers')->cascadeOnDelete();
            $table->date('day')->index();
            $table->timestamps();
            $table->unique(['class_id', 'day']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('learn_class_covers');
        Schema::dropIfExists('learn_holidays');
    }
};
