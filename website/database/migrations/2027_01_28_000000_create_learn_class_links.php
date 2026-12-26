<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // The link of a weekly class on one day only; none: it is not online on that day.
        Schema::create('learn_class_links', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->constrained('learn_classes')->cascadeOnDelete();
            $table->date('day')->index();
            $table->string('link', 500)->nullable();
            $table->timestamps();
            $table->unique(['class_id', 'day']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('learn_class_links');
    }
};
