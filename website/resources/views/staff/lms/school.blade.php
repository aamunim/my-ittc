@extends('staff.layout')
@section('title', $school->exists ? $school->t('name') : 'নতুন স্কুল')
@php use App\Support\Local; $picked = old('_token') ? array_map('intval', (array) old('students', [])) : null; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.schools') }}">Practice Teaching</a></p>
    <h1>{{ $school->exists ? $school->t('name') : 'নতুন স্কুল' }}</h1>
    <form method="post" action="{{ route('staff.lms.school', array_filter([$school->id])) }}" data-guard>@csrf
        <div class="box lms">
            <div class="pair"><div class="field"><label for="name">স্কুলের নাম</label><input id="name" name="name" value="{{ old('name', $school->name) }}" maxlength="200" required></div><div class="field"><label for="name_en">ইংরেজিতে</label><input id="name_en" name="name_en" value="{{ old('name_en', $school->name_en) }}" maxlength="200"></div></div>
            <div class="pair"><div class="field"><label for="address">ঠিকানা</label><input id="address" name="address" value="{{ old('address', $school->address) }}" maxlength="300"></div><div class="field"><label for="teacher">পর্যবেক্ষক শিক্ষক</label><select id="teacher" name="teacher_id"><option value="">এখনো ঠিক হয়নি</option>@foreach ($teachers as $t)<option value="{{ $t->id }}" @selected((int) old('teacher_id', $school->teacher_id) === $t->id)>{{ $t->t('name') }}</option>@endforeach</select></div></div>
        </div>
        <h2>প্রশিক্ষণার্থী</h2><p>যাঁরা এই স্কুলে পড়াবেন তাঁদের টিক দিন। অন্য স্কুলে থাকা কাউকে টিক দিলে তিনি এই স্কুলে চলে আসবেন।</p>
        @foreach ($batches as $name => $students)<details class="box lms" @if ($students->contains(fn ($s) => $school->exists && $s->school_id === $school->id) || $batches->count() === 1) open @endif><summary>{{ $name }} ({{ Local::digits($students->count()) }})</summary>
            @foreach ($students as $s)<label class="check"><input type="checkbox" name="students[]" value="{{ $s->id }}" @checked($picked ? in_array($s->id, $picked) : $school->exists && $s->school_id === $school->id)><span>{{ $s->name }} <small>{{ collect([Local::digits($s->code), $s->school_id && $s->school_id !== $school->id ? $s->school->t('name') : null, $s->taught_count ? Local::digits($s->taught_count).'টা ক্লাস, '.Local::digits($s->observed_count).'টা পর্যবেক্ষণ' : null])->filter()->join(', ') }}</small> @if ($s->taught_count)<a href="{{ route('staff.lms.portfolio', $s) }}" target="_blank">পোর্টফোলিও</a>@endif</span></label>@endforeach</details>@endforeach
        <div class="save"><button class="btn">সেভ করুন</button></div>
    </form>
    @if ($school->exists)<form method="post" action="{{ route('staff.lms.school.delete', $school) }}" data-ask="স্কুলটা মুছবেন? ছাত্রদের ডায়েরি থাকবে।">@csrf @method('DELETE')<button class="link">স্কুল মুছুন</button></form>@endif
@endsection
