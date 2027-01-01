<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** A teacher who is staff too goes from one part to the other without a second sign-in. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('learn_teachers', function (Blueprint $table) {
            $table->string('staff_email', 200)->nullable()->unique(); // the sign-in to MY ITTC or to staff attendance that opens this teacher's part
            $table->boolean('with_attendance')->default(false); // so does staff attendance with the same mobile number
        });
    }

    public function down(): void
    {
        Schema::table('learn_teachers', function (Blueprint $table) {
            $table->dropUnique(['staff_email']);
            $table->dropColumn(['staff_email', 'with_attendance']);
        });
    }
};
